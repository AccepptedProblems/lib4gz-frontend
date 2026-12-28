import Phaser from 'phaser';
import { FisherFinishedGame, FisherRoom } from '../../../shared/models';
import { bridgeOf, ColumnPage, GameData, PageMove } from '../bridge';
import { C } from '../constants';
import { Confirm, confirmBox } from '../look/confirm';
import { scrollThumb, ScrollThumb } from '../look/scroll-thumb';
import { button, type Button, clip, clipped, iconButton, label, listRow, panel, setupStage, wrapText } from '../look/ui';
import { backdrop } from './backdrop';
import { Fades } from './fade';
import { SCENE } from './keys';
import { LobbyStart } from './lobby';
import { RankingStart } from './ranking';
import { stagePoint } from './sea-view';
import { soundOf } from '../sound';

const UI = C.ui;
const H = UI.home;

/** Where the finished list shows, in stage units, and how far it can scroll. Null when the scene shows no list. */
interface ListView {
  x: number;
  y: number;
  w: number;
  h: number;
  max: number;
  list: Phaser.GameObjects.Container;
  thumb: ScrollThumb | null;
  rankings: Phaser.GameObjects.Container[];
}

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
  /** Counts the visits to this scene; a call that settles in another visit, or after the scene ended, does nothing. */
  private visit = 0;
  private ended = true;
  /** Set by Boot: the load just read the room, so Home need not read it again. Phaser keeps the last start data when a start passes none, so every start of Home passes it. */
  private fresh = false;
  private notice = '';
  /** The room whose Close room is being asked about, and the question while it shows. */
  private closing: FisherRoom | null = null;
  confirm: Confirm | null = null;
  /** How far the finished list is scrolled, in stage units. Survives redraws; goes to 0 with a new visit or new rows. */
  private scroll = 0;
  /** The `epoch` of the rows the scroll belongs to. */
  private epoch = 0;
  /** The list as last drawn, or null. */
  private view: ListView | null = null;
  /** A press that began inside the list: where it began, the scroll then, and whether it has moved enough to be a drag. */
  private drag: { id: number; y: number; from: number; moved: boolean } | null = null;
  /** `finishedMore` was raised for the data now on the bridge: not raised again until the data changes. */
  private asked = false;
  /** The closing line last drawn ('' for none), and whether the view stood at the end of the rows just before this redraw. */
  private footer = '';
  private atEnd = false;
  /** The notice and the Close room question fade in and out (`fade.ts`), which owns and destroys them; the rest of Home is drawn again at once. */
  fades: Fades | null = null;
  /** What the last draw handed to `fades`, by name. */
  private faded: Record<string, Phaser.GameObjects.GameObject[]> = {};

  constructor() {
    super(SCENE.home);
  }

  init(data?: HomeStart): void {
    this.fresh = data?.fresh ?? false;
    this.notice = data?.notice ?? '';
  }

  create(): void {
    this.visit++;
    soundOf(this).stop();
    this.ended = false;
    this.busy = false;
    this.message = this.notice;
    this.closing = null;
    this.confirm = null;
    this.scroll = 0;
    this.drag = null;
    this.view = null;
    this.footer = '';
    this.atEnd = false;
    this.fades = new Fades(this);
    this.faded = {};
    setupStage(this);
    const bridge = bridgeOf(this);
    this.epoch = bridge.data.finishedList.epoch;
    const unsubscribe = bridge.onDataChanged(data => this.show(data));
    const input = this.input;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.pressDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.pressMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.pressUp, this);
    input.on(Phaser.Input.Events.POINTER_WHEEL, this.wheel, this);
    // The game's destroy does not shut a scene down, so it ends the visit too. The handler touches no object.
    const end = (): void => {
      this.ended = true;
      this.visit++;
      unsubscribe();
    };
    this.events.once(Phaser.Scenes.Events.DESTROY, end);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      end();
      this.fades?.clear();
      input.off(Phaser.Input.Events.POINTER_DOWN, this.pressDown, this);
      input.off(Phaser.Input.Events.POINTER_MOVE, this.pressMove, this);
      input.off(Phaser.Input.Events.POINTER_UP, this.pressUp, this);
      input.off(Phaser.Input.Events.POINTER_WHEEL, this.wheel, this);
      this.events.off(Phaser.Scenes.Events.DESTROY, end);
    });
    this.show(bridge.data);
    if (!this.fresh) {
      // coming back (from the lobby, a game, a ranking) reads the room and the first page of both columns again
      bridge.intent('refreshRoom');
      bridge.intent('refreshHome');
    }
  }

  /** Moves the notice's and the question's fades, by the scene's time. */
  override update(time: number): void {
    this.fades?.tick(time);
  }

  private show(data: GameData): void {
    if (this.ended) return;
    // `clearScene`, but for what `fades` holds: the notice and the question, which it fades out over the new screen
    for (const o of [...this.children.list]) if (!this.fades?.owns(o)) o.destroy();
    this.confirm?.settle();
    this.confirm = null;
    this.faded = {};
    const old = this.view;
    this.atEnd = old !== null && this.scroll >= old.max - H.moreWithin;
    this.view = null;
    this.asked = false;
    if (data.finishedList.epoch !== this.epoch) {
      this.atEnd = false;
      // the rows were replaced (a return to Home read them again): the list starts at the top
      this.epoch = data.finishedList.epoch;
      this.scroll = 0;
    }
    backdrop(this);
    label(this, UI.pad, H.titleY, 'Tangerine Fisher', { size: UI.font.title, originX: 0, color: UI.colors.danger, halo: true });
    if (data.teaches) this.teacher(data); else this.student(data);
    // The question survives a redraw, and goes when the room it asks about is no longer the one shown.
    if (this.closing && data.room?.id !== this.closing.id) this.closing = null;
    if (this.closing && !this.busy) this.askClose(this.closing);
    else this.fades?.draw('home', this.faded, this.time.now);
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
      wrapText(this, H.leftX + H.columnW / 2, top + 140, data.quizzesPage.page === 1 ? 'No quiz yet. Create one with Edit quizzes.' : 'No quizzes here.', rowW, { size: UI.font.body, color: UI.colors.muted });
    }
    this.pager(H.leftX, top, data.quizzesPage);
    data.quizzes.slice(0, H.pageSize).forEach((quiz, i) => {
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
    this.finishedList(data, top, rowW);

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

  /**
   * Previous and Next as two chevron buttons on a column's heading line, with no page text. Both are off while a read for
   * the column is out or a call is; Previous on page 1 and Next with no next page are off. A column with one page has none.
   * A press only tells the host: the page changes when the host writes it.
   */
  private pager(columnX: number, top: number, view: ColumnPage): void {
    if (view.page === 1 && !view.hasNext && !view.failed) return;
    const y = top + 34;
    const right = columnX + H.columnW - H.chevronRight;
    const off = this.busy || view.busy;
    const turn = (move: PageMove) => (): void => bridgeOf(this).intent('quizPage', move);
    iconButton(this, right, y, H.chevron, 'right', turn('next'), { quiet: true, disabled: off || !view.hasNext });
    iconButton(this, right - H.chevronGap, y, H.chevron, 'left', turn('previous'), { quiet: true, disabled: off || view.page === 1 });
    if (view.failed) label(this, right - H.chevronGap - H.chevron / 2 - H.pagerFailGap, y, 'Could not load that page', { size: 18, color: UI.colors.danger, originX: 1 });
  }

  /**
   * The finished games: one list of every row the host holds, in a container clipped to the panel's list area and moved by
   * `scroll`. A "Loading…" or "Could not load more." line ends it while a read for more is out or has failed. A thin thumb
   * shows when the rows overflow. Its Ranking buttons take a press only inside the view and only if the press was not a drag.
   */
  private finishedList(data: GameData, top: number, rowW: number): void {
    const x = H.rightX + H.rowInset;
    const y = top + H.listTop;
    const rows = data.finished;
    const more = data.finishedList;
    if (rows.length === 0) {
      this.footer = '';
      wrapText(this, H.rightX + H.columnW / 2, top + 140, 'No finished game yet.', rowW, { size: UI.font.body, color: UI.colors.muted });
      return;
    }
    const step = UI.row.h + UI.row.gap;
    const footer = more.busy ? 'Loading…' : more.failed ? 'Could not load more.' : '';
    const content = rows.length * step - UI.row.gap + (footer ? H.footerH : 0);
    const max = Math.max(0, content - H.listH);
    this.scroll = Math.min(this.scroll, max);
    // A closing line that appears or changes under a view already at the end moves the scroll to the new end, so it shows.
    // The scroll is set here, not by `scrollTo`: moving it in code is not a scroll down and asks for nothing.
    if (footer && footer !== this.footer && this.atEnd) this.scroll = max;
    this.footer = footer;
    const list = this.add.container(0, -this.scroll);
    const put = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      list.add(o);
      return o;
    };
    const rankings: Phaser.GameObjects.Container[] = [];
    rows.forEach((game, i) => {
      const ry = y + i * step;
      put(listRow(this, x, ry, rowW));
      put(clipped(this, x + 20, ry + 24, game.quizTitle, rowW - 200, { size: UI.font.small, typed: true, originX: 0 }));
      const facts = [formatDate(game.finishedAt), game.endedEarly ? 'ended early' : '', `${game.players} ${game.players === 1 ? 'player' : 'players'}`].filter(Boolean);
      put(label(this, x + 20, ry + 52, facts.join('  ·  '), { size: 18, color: UI.colors.muted, originX: 0 }));
      const ranking: Phaser.GameObjects.Container = button(this, x + rowW - 20 - 80, ry + UI.row.h / 2, 'Ranking', () => this.ranking(game), {
        w: 160, h: 52, size: UI.font.small, quiet: true, disabled: this.busy, guard: pointer => this.canPress(ranking, pointer),
      });
      rankings.push(put(ranking));
    });
    if (footer) put(label(this, x + rowW / 2, y + rows.length * step + H.footerGap, footer, { size: UI.font.small, color: more.failed ? UI.colors.danger : UI.colors.muted }));
    clip(this, list, x - UI.row.line, y - UI.row.line, rowW + 2 * UI.row.line, H.listH);
    const thumb = scrollThumb(this, H.rightX + H.columnW - H.thumbInset - H.thumbW, y, H.listH, content);
    thumb?.set(this.scroll);
    this.view = { x, y, w: rowW, h: H.listH, max, list, thumb, rankings };
    this.enableVisible();
  }

  /** Whether a press on a Ranking button counts: not after a drag, and only where the list shows (the pointer's place, or the button's own when none is given). */
  private canPress(ranking: Phaser.GameObjects.Container, pointer?: Phaser.Input.Pointer): boolean {
    const v = this.view;
    if (!v || this.drag?.moved) return false;
    if (pointer) return this.inList(pointer);
    const mid = v.list.y + ranking.y;
    return mid >= v.y && mid <= v.y + v.h;
  }

  /** Whether a pointer is over the list's view. */
  private inList(pointer: Phaser.Input.Pointer): boolean {
    const v = this.view;
    if (!v) return false;
    const p = stagePoint(this.cameras.main, pointer.x, pointer.y);
    return p.x >= v.x && p.x <= v.x + v.w && p.y >= v.y && p.y <= v.y + v.h;
  }

  /** Switches the hit test of every Ranking button wholly out of the view off, so it shows no hand and takes nothing. A busy Home keeps them all off already. */
  private enableVisible(): void {
    const v = this.view;
    if (!v || this.busy) return;
    for (const b of v.rankings) {
      if (!b.input) continue;
      const top = v.list.y + b.y - b.height / 2;
      b.input.enabled = top < v.y + v.h && top + b.height > v.y;
    }
  }

  private pressDown(pointer: Phaser.Input.Pointer): void {
    this.drag = this.view && this.inList(pointer) ? { id: pointer.id, y: stagePoint(this.cameras.main, pointer.x, pointer.y).y, from: this.scroll, moved: false } : null;
  }

  /** A press that moves more than `C.ui.home.dragPx` is a drag: the list follows it, and the button under it will not fire. */
  private pressMove(pointer: Phaser.Input.Pointer): void {
    const d = this.drag;
    if (!d || d.id !== pointer.id) return;
    if (!pointer.isDown) {
      this.drag = null;
      return;
    }
    const dy = stagePoint(this.cameras.main, pointer.x, pointer.y).y - d.y;
    if (Math.abs(dy) > H.dragPx && !d.moved) {
      d.moved = true;
      // the press is a drag now: no Ranking button stays painted held (the tap rule is `canPress`, unchanged)
      for (const b of this.view?.rankings ?? []) (b as Button).release();
    }
    if (d.moved) this.scrollTo(d.from - dy, dy < 0);
  }

  /** After the buttons' own release, which reads `moved`. */
  private pressUp(): void {
    this.drag = null;
  }

  private wheel(pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    if (!this.inList(pointer)) return;
    const lines = (pointer.event as WheelEvent | undefined)?.deltaMode === 1 ? H.wheelLine : 1;
    this.scrollTo(this.scroll + dy * lines, dy > 0);
  }

  /** Moves the list directly (no easing, whatever the motion setting), clamped at both ends. */
  private scrollTo(to: number, down: boolean): void {
    const v = this.view;
    if (!v) return;
    this.scroll = Math.min(Math.max(to, 0), v.max);
    v.list.y = -this.scroll;
    v.thumb?.set(this.scroll);
    this.enableVisible();
    if (down) this.askForMore();
  }

  /** Near the end of the rows, with more to read and no read out: asks the host, once for the data on the bridge. */
  private askForMore(): void {
    const v = this.view;
    const more = bridgeOf(this).data.finishedList;
    if (!v || this.asked || !more.hasMore || more.busy || this.scroll < v.max - H.moreWithin) return;
    this.asked = true;
    const visit = this.visit;
    // a tick later: the host's answer redraws the scene, which must not happen inside the input event that got here
    this.time.delayedCall(0, () => { if (visit === this.visit && !this.ended) bridgeOf(this).intent('finishedMore'); });
  }
  private column(x: number, top: number, heading: string): void {
    panel(this, x, top, H.columnW, H.columnH);
    label(this, x + H.rowInset + 10, top + 34, heading, { size: UI.font.heading, originX: 0 });
  }

  /** The last refusal, in red; `originX` 0.5 centres it on `x`. */
  private note(x: number, y: number, width: number, originX = 0.5): void {
    if (this.message) this.faded['notice'] = [wrapText(this, x, y, this.message, width, { size: UI.font.small, color: UI.colors.danger, originX, halo: true })];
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
    this.faded['confirm'] = [...this.confirm.objects];
    this.fades?.draw('home', this.faded, this.time.now);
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
