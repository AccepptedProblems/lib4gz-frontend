import Phaser from 'phaser';
import { FisherFinishedGame, FisherRoom } from '../../../shared/models';
import { bridgeOf, GameData } from '../bridge';
import { C } from '../constants';
import { Confirm, confirmBox } from '../look/confirm';
import { backdrop, button, clearScene, clipped, label, listRow, panel, setupStage, wrapText } from '../look/ui';
import { SCENE } from './keys';
import { LobbyStart } from './lobby';
import { RankingStart } from './ranking';

const UI = C.ui;
const H = UI.home;

/** What a start of Home passes: always `fresh` (Phaser keeps the last start data when none is passed). */
export interface HomeStart {
  fresh?: boolean;
  /** A line to show at once, as the lobby's "The room was closed." */
  notice?: string;
}

/**
 * A teacher sees the open room (when there is one), their quizzes with Open room, the course's
 * finished games and Edit quizzes. A student sees the open room with Join, or that there is none.
 * The host keeps `data.room` fresh while none shows, so a room appearing redraws this scene.
 */
export class HomeScene extends Phaser.Scene {
  /** True while a call is out: the buttons are off, so a press is never sent twice. */
  private busy = false;
  /** The server's last refusal, for people. */
  private message = '';
  /** The page of quizzes shown, from 0. */
  private page = 0;
  /** Counts the visits to this scene; a call that settles in another visit, or after the scene ended, does nothing. */
  private visit = 0;
  private ended = true;
  /** Set by Boot: the load just read the room, so Home need not read it again. Phaser keeps the last start data when a start passes none, so every start of Home passes it. */
  private fresh = false;
  private notice = '';
  /** The room whose Close room is being asked about, and the question while it shows. */
  private closing: FisherRoom | null = null;
  confirm: Confirm | null = null;

  constructor() {
    super(SCENE.home);
  }

  init(data?: HomeStart): void {
    this.fresh = data?.fresh ?? false;
    this.notice = data?.notice ?? '';
  }

  create(): void {
    this.visit++;
    this.ended = false;
    this.busy = false;
    this.message = this.notice;
    this.page = 0;
    this.closing = null;
    this.confirm = null;
    setupStage(this);
    const bridge = bridgeOf(this);
    const unsubscribe = bridge.onDataChanged(data => this.show(data));
    // The game's destroy does not shut a scene down, so it ends the visit too. The handler touches no object.
    const end = (): void => {
      this.ended = true;
      this.visit++;
      unsubscribe();
    };
    this.events.once(Phaser.Scenes.Events.DESTROY, end);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      end();
      this.events.off(Phaser.Scenes.Events.DESTROY, end);
    });
    this.show(bridge.data);
    if (!this.fresh) {
      // coming back (from the lobby, a game, a ranking) reads the room and the finished games again
      bridge.intent('refreshRoom');
      bridge.intent('refreshFinished');
    }
  }

  private show(data: GameData): void {
    if (this.ended) return;
    clearScene(this);
    this.confirm = null;
    backdrop(this);
    label(this, UI.pad, H.titleY, 'Tangerine Fisher', { size: UI.font.title, bold: true, originX: 0, color: UI.colors.onAccent });
    if (data.teaches) this.teacher(data); else this.student(data);
    // The question survives a redraw, and goes when the room it asks about is no longer the one shown.
    if (this.closing && data.room?.id !== this.closing.id) this.closing = null;
    if (this.closing && !this.busy) this.askClose(this.closing);
  }

  private student(data: GameData): void {
    const x = (UI.stage.w - H.studentW) / 2;
    const cx = UI.stage.w / 2;
    panel(this, x, H.studentY, H.studentW, H.studentH);
    const room = data.room;
    if (!room) {
      wrapText(this, cx, H.studentY + H.studentH / 2, 'No room yet. Your teacher opens one.', H.studentW - 2 * UI.pad, { size: UI.font.heading });
    } else {
      clipped(this, cx, H.studentY + 90, room.quizTitle, H.studentW - 2 * UI.pad, { size: UI.font.heading, typed: true });
      label(this, cx, H.studentY + 150, stateText(room), { size: UI.font.small, color: UI.colors.muted });
      button(this, cx, H.studentY + 235, 'Join', () => this.enter(room), { disabled: this.busy });
    }
    this.note(cx, H.studentY + H.studentH + 50, H.studentW);
  }

  private teacher(data: GameData): void {
    const room = data.room;
    const mine = room !== null && room.hostId === data.user.id;
    if (room) this.roomBoard(room, mine);
    const top = room ? H.columnTopWithRoom : H.columnTop;

    this.column(H.leftX, top, 'Your quizzes');
    const rowX = H.leftX + H.rowInset;
    const rowW = H.columnW - 2 * H.rowInset;
    if (data.quizzes.length === 0) {
      wrapText(this, H.leftX + H.columnW / 2, top + 140, 'No quiz yet. Create one with Edit quizzes.', rowW, { size: UI.font.body, color: UI.colors.muted });
    }
    const pages = Math.max(1, Math.ceil(data.quizzes.length / H.maxQuizzes));
    this.page = Math.min(this.page, pages - 1);
    if (pages > 1) this.pager(data, pages);
    data.quizzes.slice(this.page * H.maxQuizzes, (this.page + 1) * H.maxQuizzes).forEach((quiz, i) => {
      const y = top + 70 + i * (UI.row.h + UI.row.gap);
      listRow(this, rowX, y, rowW);
      clipped(this, rowX + 20, y + 24, quiz.title, rowW - 280, { size: UI.font.small, typed: true, originX: 0 });
      label(this, rowX + 20, y + 52, `${quiz.questionCount} ${quiz.questionCount === 1 ? 'question' : 'questions'}`, { size: 18, color: UI.colors.muted, originX: 0 });
      if (quiz.questionCount === 0) {
        label(this, rowX + rowW - 20, y + UI.row.h / 2, 'Add questions first', { size: 18, color: UI.colors.muted, originX: 1 });
      } else if (!room) {
        button(this, rowX + rowW - 20 - 100, y + UI.row.h / 2, 'Open room', () => this.open(quiz.id), { w: 200, h: 52, size: UI.font.small, disabled: this.busy });
      }
    });

    this.column(H.rightX, top, 'Finished games');
    const finishedX = H.rightX + H.rowInset;
    if (data.finished.length === 0) {
      wrapText(this, H.rightX + H.columnW / 2, top + 140, 'No finished game yet.', rowW, { size: UI.font.body, color: UI.colors.muted });
    }
    data.finished.slice(0, H.maxFinished).forEach((game, i) => {
      const y = top + 70 + i * (UI.row.h + UI.row.gap);
      listRow(this, finishedX, y, rowW);
      clipped(this, finishedX + 20, y + 24, game.quizTitle, rowW - 200, { size: UI.font.small, typed: true, originX: 0 });
      const facts = [formatDate(game.finishedAt), game.endedEarly ? 'ended early' : '', `${game.players} ${game.players === 1 ? 'player' : 'players'}`].filter(Boolean);
      label(this, finishedX + 20, y + 52, facts.join('  ·  '), { size: 18, color: UI.colors.muted, originX: 0 });
      button(this, finishedX + rowW - 20 - 80, y + UI.row.h / 2, 'Ranking', () => this.ranking(game), { w: 160, h: 52, size: UI.font.small, quiet: true, disabled: this.busy });
    });

    button(this, UI.pad + UI.button.w / 2 - 20, H.commandY, 'Edit quizzes', () => bridgeOf(this).intent('editQuizzes'), { quiet: true });
    this.note(H.messageX, H.commandY, H.messageW, 0);
  }

  /** The open room: its quiz, where it stands, Enter, and Close room for its host. */
  private roomBoard(room: FisherRoom, mine: boolean): void {
    panel(this, H.leftX, H.roomY, H.rightX + H.columnW - H.leftX, H.roomH);
    clipped(this, H.leftX + 30, H.roomY + 34, room.quizTitle, 800, { size: UI.font.body, typed: true, originX: 0 });
    label(this, H.leftX + 30, H.roomY + 70, `Open room  ·  ${stateText(room)}`, { size: UI.font.small, color: UI.colors.muted, originX: 0 });
    const right = H.rightX + H.columnW - 30;
    button(this, right - 120, H.roomY + H.roomH / 2, 'Enter', () => this.enter(room), { w: 240, h: 56, disabled: this.busy });
    if (mine) button(this, right - 120 - 260, H.roomY + H.roomH / 2, 'Close room', () => this.askClose(room), { w: 240, h: 56, quiet: true, disabled: this.busy });
  }

  /** "page 2 of 3" with Previous and Next, on the quizzes column's heading line. */
  private pager(data: GameData, pages: number): void {
    const top = data.room ? H.columnTopWithRoom : H.columnTop;
    const y = top + 34;
    const right = H.leftX + H.columnW - H.rowInset;
    const turn = (by: number): void => {
      this.page += by;
      this.show(bridgeOf(this).data);
    };
    button(this, right - 45, y, 'Next', () => turn(1), { w: 90, h: 40, size: 18, quiet: true, disabled: this.page >= pages - 1 });
    button(this, right - 145, y, 'Previous', () => turn(-1), { w: 90, h: 40, size: 18, quiet: true, disabled: this.page === 0 });
    label(this, right - 210, y, `page ${this.page + 1} of ${pages}`, { size: 18, color: UI.colors.muted, originX: 1 });
  }

  private column(x: number, top: number, heading: string): void {
    panel(this, x, top, H.columnW, H.columnH);
    label(this, x + H.rowInset + 10, top + 34, heading, { size: UI.font.heading, bold: true, originX: 0 });
  }

  /** The last refusal, in red; `originX` 0.5 centres it on `x`. */
  private note(x: number, y: number, width: number, originX = 0.5): void {
    if (this.message) wrapText(this, x, y, this.message, width, { size: UI.font.small, color: UI.colors.danger, originX, bold: true });
  }

  private enter(room: FisherRoom): void {
    if (this.busy || this.ended) return;
    const start: LobbyStart = { room };
    this.scene.start(SCENE.lobby, start);
  }

  private open(quizId: string): void {
    if (this.busy) return;
    this.settle(bridgeOf(this).calls.openRoom(quizId), room => this.enter(room), false);
  }

  /** Reads a finished game's saved ranking and shows it on the ranking screen, with no visit. */
  private ranking(game: FisherFinishedGame): void {
    if (this.busy) return;
    this.settle(bridgeOf(this).calls.ranking(game.id), saved => {
      if (this.ended) return;
      const start: RankingStart = {
        title: saved.quizTitle, early: saved.endedEarly, rows: saved.ranking, me: bridgeOf(this).data.user.id, saved: true, finishedAt: saved.finishedAt,
      };
      this.scene.start(SCENE.ranking, start);
    }, false);
  }

  /** Close room asks once, over the screen: it ends the room, and a started game, for everyone. */
  private askClose(room: FisherRoom): void {
    if (this.busy || this.confirm) return;
    this.closing = room;
    this.confirm = confirmBox(this, {
      text: 'Close the room for everyone?',
      minor: room.state === 'LOBBY' ? 'Everyone in it goes back, and nobody can join it again.' : 'The game ends now for everyone, ranked as it stands.',
      yes: 'Close room',
      no: 'Keep it open',
      depth: 100,
      onYes: () => {
        this.closing = null;
        this.close(room);
      },
      onNo: () => {
        this.closing = null;
        this.show(bridgeOf(this).data);
      },
    });
  }

  private close(room: FisherRoom): void {
    if (this.busy) return;
    this.settle(bridgeOf(this).calls.closeRoom(room.id), () => undefined, true);
  }

  /**
   * Runs a call with the buttons off; a refusal shows as text (and, when `reread`, asks the host
   * for the room again, since the screen may be stale). A call that settles after this visit
   * ended, or in a later visit, does nothing.
   */
  private settle<T>(call: Promise<T>, done: (value: T) => void, reread: boolean): void {
    const visit = this.visit;
    const same = (): boolean => visit === this.visit && !this.ended;
    this.busy = true;
    this.message = '';
    // Redrawn a tick later: the press that got here must finish before its button is destroyed.
    this.time.delayedCall(0, () => { if (same()) this.show(bridgeOf(this).data); });
    call.then(
      value => {
        if (!same()) return;
        this.busy = false;
        this.show(bridgeOf(this).data);
        done(value);
      },
      (text: unknown) => {
        if (!same()) return;
        this.busy = false;
        this.message = typeof text === 'string' ? text : 'Something went wrong. Please try again.';
        this.show(bridgeOf(this).data);
        if (reread) bridgeOf(this).intent('refreshRoom');
      },
    );
  }
}

function stateText(room: FisherRoom): string {
  return room.state === 'LOBBY' ? 'in the lobby' : 'playing';
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
