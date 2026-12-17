import Phaser from 'phaser';
import { AnswerField, openAnswerField } from '../answer-field';
import { C } from '../constants';
import { finePointer, motionOf, upright } from '../device';
import type { MyAnswer } from '../engine/connection';
import { RoomState, Status } from '../engine/room';
import { HOST_CLOSED, Phase, QuestionMsg, RevealMsg, spotUsed, usedHooks } from '../engine/wire';
import { LAYER } from '../look/layers';
import { createRipples, Ripples } from '../look/ripple';
import { timeBar, TimeBar, timeColor } from '../look/time-bar';
import { button, iconButton, label, panel, plate, setupStage, wrapText } from '../look/ui';
import { RoomVisit, visitsOf } from '../visit';
import type { FisherRoom } from '../../../shared/models';
import { bridgeOf } from '../bridge';
import { NET } from '../engine/numbers';
import { DRAFT_KEY, SCENE } from './keys';
import { BROKEN } from './guard';
import { Fades } from './fade';
import { keepPress, pressableNow } from './press';
import { boardWords, runBoardAction } from './over';
import type { RankingStart } from './ranking';
import { BoardDrawn, BoardRow, boardRows, drawBoard, rowTop, setRowTop } from './break-board';
import { drawMenu, MenuDrawn, MenuModel, rowsThatFit, standingRows } from './round-menu';
import { RoundStage } from './round-stage';
import { stagePoint } from './sea-view';
import { soundOf } from '../sound';

const UI = C.ui;
const R = C.round;
const STAGE = UI.stage;

/** Whether a key came from a field a person types in, anywhere on the page: Phaser hears every key on the window. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

type Drawn = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth;

/** A host's command sent and not yet seen through: its button shows it and takes no second press. */
export type HostPending = 'pause' | 'resume' | 'end';

interface StripBox { left: number; w: number; cell: number; lift: number; overSchool: boolean }

/**
 * The rounds, on the visit the lobby began: the lead-in, a hook round, a net round, each reveal and the waits between
 * questions. Every frame reads the room's state and the phase at the server's time (`live.phaseNow()`);
 * nothing here reads the browser's own clock for what the server decides. The sea and everything in it is the
 * `RoundStage`; this scene owns the widgets over it, the taps, the net round's typing bar, the menu (the corner's gear
 * or Esc: the standings, and Pause, End game and Quit for a host, Quit for a player) over the game that runs on behind
 * it, and the way out: to the ranking once the game has ended, or Home on Quit or a board's Back.
 */
export class RoundScene extends Phaser.Scene {
  visit: RoomVisit | null = null;
  stage: RoundStage | null = null;
  /** The rings of the taps on open water the engine took. */
  ripples: Ripples | null = null;
  /** The net round's typing bar while it shows. */
  field: AnswerField | null = null;
  /** Typing bars taken away and fading out, with the scene's time they left: each is taken out of the page `C.ui.fadeMs` later, or at once at the scene's end or a stop. */
  private fieldsGone: { field: AnswerField; at: number }[] = [];
  /** Every widget of the scene that comes or goes, faded in and out (`fade.ts`): it owns and destroys them. */
  fades: Fades | null = null;
  /** What was typed when the bar left with question `n` still mine to answer: it comes back in the bar. Nothing else of the answer is kept here: the engine has it (`myAnswer`). */
  private draft: { n: number; opensAt: number; text: string } | null = null;
  /** The host's command on its way: cleared by the state that shows it done, its own refusal, or the connection lost. */
  pending: HostPending | null = null;
  /** The menu while it is open; `confirming` while End game asks "End the game for everyone?" in it. */
  menu: { confirming: boolean } | null = null;
  private menuUi: MenuDrawn | null = null;
  private menuKey = '';
  /** The first time each pause's end was seen, and how far off it was then: a short wait is the one after a restart. */
  private pauseSeen: { until: number; left: number } | null = null;
  private toast: { text: string; until: number } | null = null;
  /** What the last redraw of the strip and of the top bar's group drew, by name, for `fades`. */
  private panelUi: Record<string, Drawn[]> = {};
  private hudUi: Record<string, Drawn[]> = {};
  private panelKey = '';
  private hudKey = '';
  /** The break's ranking board while it shows (the third widget group), the rows it was drawn for, and the break it was first shown for, with the scene's time then. */
  private boardUi: BoardDrawn | null = null;
  private boardRows: BoardRow[] = [];
  private boardKey = '';
  private boardFor: { until: number; at: number; still: boolean } | null = null;
  /** The board was last handed to `fades` with its new rows under their own name: the slide had ended. */
  private boardFresh = false;
  /** The strip's content height for the question it was worked out for: its text alone sets it, so it stays through lead-in, question and reveal. */
  private box: { key: string; content: number } | null = null;
  /** The strip's floor: the left cell's, or the result's two lines at their biggest letters. */
  private floorH = 0;
  /** The time bar on the strip's top edge while the question shows, and the seconds in the left cell: set every frame. */
  private bar: TimeBar | null = null;
  private seconds: Phaser.GameObjects.Text | null = null;
  /** The fraction the bar last showed and the end it counted to: it does not rise while it counts to the same end. */
  private barLeft: { end: number; fraction: number } | null = null;
  /** The question strip's box while it shows: the clock and the count sit in its left cell. */
  private strip: { top: number; bottom: number; left: number; w: number } | null = null;
  private ended = true;
  /** A player's board for a room the host closed: the scene's time it first showed (the count runs from it), its count's text, and whether the scene left (Back and the count's end in one frame leave once). */
  private closedAt: number | null = null;
  private count: Phaser.GameObjects.Text | null = null;
  private leaving = false;
  /**
   * A join that landed in a lobby: the course's room read again (`refreshRoom`) before the Lobby starts on it. `since` is
   * the scene's time it was asked, `room` the next write of `data.room` (undefined until it comes), `off` the listener.
   */
  private nextRoom: { since: number; room?: FisherRoom | null; off: () => void } | null = null;
  /** The last second each countdown showed, by the server time it counts to. */
  private readonly counted = new Map<number, number>();
  /** The start countdown: the lowest number it showed for the break's end (never back up), the word on screen with the scene's time it changed, and its text. */
  private startSeen: { until: number; n: number } | null = null;
  private startWord: string | null = null;
  private startAt = 0;
  private startText: Phaser.GameObjects.Text | null = null;

  constructor() {
    super(SCENE.round);
  }

  create(): void {
    setupStage(this);
    this.ended = false;
    this.visit = visitsOf(this).current;
    this.stage = new RoundStage(this);
    this.ripples = createRipples(this);
    this.field = null;
    // what was typed before Play here (another visit to the same room) comes back in the bar
    const kept = this.registry.get(DRAFT_KEY) as { room: string; n: number; opensAt: number; text: string } | undefined;
    this.registry.remove(DRAFT_KEY);
    this.draft = kept && kept.room === this.visit?.room.id ? { n: kept.n, opensAt: kept.opensAt, text: kept.text } : null;
    this.toast = null;
    this.pending = null;
    this.menu = null;
    this.menuUi = null;
    this.menuKey = '';
    this.pauseSeen = null;
    this.panelUi = {};
    this.hudUi = {};
    this.fades = new Fades(this);
    this.fieldsGone = [];
    this.panelKey = '';
    this.hudKey = '';
    this.boardUi = null;
    this.boardRows = [];
    this.boardKey = '';
    this.boardFor = null;
    this.boardFresh = false;
    this.strip = null;
    this.box = null;
    this.bar = null;
    this.seconds = null;
    this.barLeft = null;
    this.counted.clear();
    this.startSeen = null;
    this.startWord = null;
    this.startText = null;
    this.closedAt = null;
    this.count = null;
    this.leaving = false;
    this.nextRoom = null;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.tapSea, this);
    this.input.keyboard?.on('keydown-ESC', this.escape, this);
    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.digit, this);
    // a game stopped by an error (`guard.ts`) takes no answer, and leaves no bar fading: its clock stops
    this.game.events.once(BROKEN, this.stopFields, this);
    const end = (): void => {
      this.game.events.off(BROKEN, this.stopFields, this);
      this.input.keyboard?.off('keydown-ESC', this.escape, this);
      this.input.keyboard?.off(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, this.digit, this);
      if (!this.ended && this.draft && this.visit) this.registry.set(DRAFT_KEY, { room: this.visit.room.id, ...this.draft });
      this.ended = true;
      this.menu = null;
      this.dropNextRoom();
      this.stopFields();
      // what still shows or fades goes with the scene
      this.fades?.clear();
      this.stage?.destroy();
      this.stage = null;
      this.ripples?.destroy();
      this.ripples = null;
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, end);
    this.events.once(Phaser.Scenes.Events.DESTROY, end);
    this.update(this.time.now);
  }

  override update(time: number): void {
    if (this.ended || this.leaving) return;
    const visit = this.visit;
    if (!visit) {
      this.scene.start(SCENE.home, { fresh: false });
      return;
    }
    let s = visit.live.state;
    // The engine keeps the ranking through the server's close that follows `ended`.
    if (s.ended !== null) {
      const start: RankingStart = { title: visit.room.quizTitle, early: s.ended.early, rows: s.ended.ranking, me: s.me, saved: false };
      // Every person but the host is taken Home by itself after an early end.
      if (s.ended.early && s.me !== s.host) start.leave = { notice: 'The host ended the game.', ms: R.hostEndMs };
      this.scene.start(SCENE.ranking, start);
      return;
    }
    // A join or rejoin that lands in a lobby is in the course's next room, which this page knows nothing of: the room is
    // read again, and the Lobby starts on what it says. Until then the stage is dimmed under "Connecting…".
    if (s.status.kind === 'in-room' && s.phase === 'lobby') {
      if (this.toNextRoom(time)) return;
      s = { ...s, status: { kind: 'connecting' } };
    } else this.dropNextRoom();
    // A room closed under a running game: a player's board counts down to Home from the frame it first shows.
    if (s.status.kind === 'over' && s.status.why === 'room-closed' && s.me !== s.host) {
      this.closedAt ??= time;
      if (time - this.closedAt >= R.hostEndMs) {
        this.leave();
        return;
      }
    } else this.closedAt = null;
    const now = visit.live.serverNow();
    const phase = visit.live.phaseNow();
    const refusal = visit.newRefusal();
    if (refusal !== null) {
      this.toast = { text: refusal.reason, until: time + R.toast.ms };
      // A refusal clears only the pending command it was for.
      if (this.pending !== null && refusal.of === this.pending) this.pending = null;
    }
    this.settlePending(s, phase);
    if (this.menu && !menuAllowed(s, phase)) this.menu = null;
    if (this.toast && time >= this.toast.until) this.toast = null;
    this.stage?.frame(s, now, phase, time, motionOf(this), finePointer(this));
    this.ripples?.tick(time, motionOf(this));
    this.syncField(s, phase, visit, time);
    this.drawPanel(s, phase, time);
    this.drawHud(s, phase, now, visit.live.myAnswer(), time);
    this.setBar(s, phase, now, time);
    this.startFrame(s, phase, now, time);
    this.boardFrame(s, phase, time);
    this.menuFrame(s, phase, now, time);
    this.fades?.tick(time);
    if (this.closedAt !== null) this.count?.setText(countWords(Math.ceil((R.hostEndMs - (time - this.closedAt)) / 1000)));
    pressableNow(this);
  }

  /** A pause is done once `paused` came, a resume once the pause lifted; whatever was queued went with a lost connection. */
  private settlePending(s: RoomState, phase: Phase | null): void {
    if (this.pending === null) return;
    if (s.status.kind !== 'in-room') this.pending = null;
    else if (this.pending === 'pause' && phase === 'paused' && s.pause !== null) this.pending = null;
    else if (this.pending === 'resume' && (s.pause === null || phase !== 'paused')) this.pending = null;
  }

  // ---- The typing bar ----

  /**
   * Shown while the engine says this question takes my answer (`canAnswer`: joined, a net question's clock running,
   * playing, nothing of mine taken or on its way), and the game is covered neither for being held upright nor by the
   * menu. It leaves on a dropped connection or under the menu and comes back after `joined` or the menu's close if the
   * question is still open: with what was typed, else with an answer of mine the server did not take (refused, or lost
   * with the drop).
   */
  private syncField(s: RoomState, phase: Phase | null, visit: RoomVisit, time: number): void {
    // a bar that left is taken out of the page once its fade is over
    this.fieldsGone = this.fieldsGone.filter(g => {
      if (time - g.at < UI.fadeMs) return true;
      g.field.remove();
      return false;
    });
    const q = s.question;
    const wanted = !visit.isClosed && s.status.kind === 'in-room' && !upright(this) && this.menu === null && visit.live.canAnswer();
    const mine = visit.live.myAnswer();
    if (wanted && !this.field && q) {
      const host = this.game.canvas?.parentElement ?? document.body;
      const lost = mine?.state === 'not-taken' ? mine.text ?? '' : '';
      this.field = openAnswerField(host, {
        initial: this.draft?.n === q.n && this.draft.opensAt === q.opensAt ? this.draft.text : lost,
        question: q.text,
        send: text => {
          if (this.ended || this.visit === null) return false;
          const sent = this.visit.live.answer(text);
          if (sent) soundOf(this).fx('send');
          return sent;
        },
      });
      this.draft = null;
    } else if (!wanted && this.field) {
      // Taken away with nothing of mine taken or on its way (a drop, the phone turned, the menu): keep what was typed.
      if (q && phase === 'question' && (mine === null || mine.state === 'not-taken')) this.draft = { n: q.n, opensAt: q.opensAt, text: this.field.input.value };
      // disabled at once, out of the page after its fade
      this.field.remove(true);
      this.fieldsGone.push({ field: this.field, at: time });
      this.field = null;
    }
    if (this.draft !== null && (q === null || q.n !== this.draft.n || q.opensAt !== this.draft.opensAt)) this.draft = null;
  }

  /** The scene's end or a stop: the bar, and every bar still fading out, go at once. */
  private stopFields(): void {
    this.field?.remove();
    this.field = null;
    for (const g of this.fieldsGone) g.field.remove();
    this.fieldsGone = [];
  }

  // ---- Taps ----

  /**
   * A tap in the water sends a point; in an open hook question one on a hook (within `R.hookHit` sea units of its point,
   * the nearest when two are; or on its tag) sends that hook. A spot the question does not use has no hook: a tap there
   * is a point like any other water. The fish moves only when the server's swim comes. The
   * engine sends only what the server takes (`canTap`): a point in a break, a lead-in and an open question of either
   * kind, a hook only in an open hook question, nothing in a reveal or a pause. Under the menu the sea takes no tap.
   */
  private tapSea(pointer: { x: number; y: number }, over: unknown[]): void {
    if (this.ended || !this.visit || over.length > 0 || upright(this) || this.menu !== null) return;
    const s = this.visit.live.state;
    const sea = s.sea;
    if (sea === null || s.watching || !this.stage || s.status.kind !== 'in-room') return;
    const p = stagePoint(this.cameras.main, pointer.x, pointer.y);
    const x = (p.x * sea.width) / STAGE.w;
    const y = (p.y * sea.height) / STAGE.h;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // The hooks are out only while a hook question's clock runs: in its reading time they are still in the anglers' hands.
    const n = s.question?.n ?? null;
    const hooksOut = s.question?.kind === 'choice' && this.visit.live.phaseNow() === 'question';
    let hook = -1;
    let best = R.hookHit;
    sea.hooks.forEach((h, i) => {
      const d = Math.sqrt((h.x - x) ** 2 + (h.y - y) ** 2);
      // a resting angler's spot has no hook: a tap there is water, a point
      if (hooksOut && spotUsed(s.question, i) && d <= best) {
        best = d;
        hook = i;
      }
    });
    if (hook < 0 && hooksOut) {
      hook = this.stage.hookTargets().findIndex(t => t.tag !== null && p.x >= t.tag.left && p.x <= t.tag.right && p.y >= t.tag.top && p.y <= t.tag.bottom);
    }
    if (hook >= 0 && hook < sea.hooks.length) this.chooseHook(hook);
    else if (p.y >= C.sea.waterline && this.visit.live.tap({ x, y })) {
      this.ripples?.add(p.x, p.y);
      soundOf(this).fx('tap');
      if (n !== null) this.stage.chose(n, null, this.visit.live.serverNow());
    }
  }

  /**
   * The one way a tap or a key chooses hook `spot`: it sends the tap the engine allows (`canTap`) and says whether it was
   * sent. Nothing goes, and false comes back, unless the round would take a tap on a hook now: in the room, a hook
   * question's clock running, the menu closed, the stage not covered, the reader playing and a member of the question.
   */
  chooseHook(spot: number): boolean {
    if (this.ended || !this.visit || upright(this) || this.menu !== null) return false;
    const s = this.visit.live.state;
    if (s.watching || s.status.kind !== 'in-room' || s.question?.kind !== 'choice' || this.visit.live.phaseNow() !== 'question') return false;
    const n = s.question.n;
    if (!spotUsed(s.question, spot) || !this.visit.live.tap({ hook: spot })) return false;
    this.stage?.chose(n, spot, this.visit.live.serverNow());
    soundOf(this).fx('choose');
    return true;
  }

  /** The keys 1 to 4 and the number pad's choose the hooks in use, left to right. A held key's repeats and a key with Ctrl, Alt or Cmd do nothing. */
  private digit(event: KeyboardEvent): void {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || typing(event.target)) return;
    const code = event.keyCode;
    const n = code >= 49 && code <= 52 ? code - 48 : code >= 97 && code <= 100 ? code - 96 : 0;
    const q = this.visit?.live.state.question;
    if (n === 0 || !q || q.kind !== 'choice') return;
    const spot = usedHooks((q.options ?? []).filter(o => typeof o === 'string').length)[n - 1];
    if (spot !== undefined) this.chooseHook(spot);
  }

  // ---- The question's panel, the strip, the reveal's line ----

  private drawPanel(s: RoomState, phase: Phase | null, time: number): void {
    const q = s.question;
    const inGame = s.status.kind === 'in-room' || s.status.kind === 'reconnecting';
    const mode = !inGame || !q ? 'none'
      : phase === 'lead-in' || phase === 'question' ? 'strip'
        : phase === 'reveal' && s.reveal && s.reveal.n === q.n ? 'result' : 'none';
    const key = JSON.stringify([mode, q?.n, q?.text, mode === 'result' ? this.resultLines(s, q!, s.reveal!) : null]);
    if (key === this.panelKey) return;
    // the box keeps one name from the lead-in through the reveal: it fades in with the question and out after its reveal
    this.panelUi = {};
    this.strip = null;
    this.bar = null;
    if (q && mode === 'strip') this.questionStrip(q);
    else if (q && mode === 'result') this.resultStrip(q, this.resultLines(s, q, s.reveal!));
    this.fades?.draw('panel', this.panelUi, time);
    this.panelKey = key;
  }

  /** From the lead-in through the question: the question whole in the strip, its clock and count in a left cell, the time bar on its top edge. */
  private questionStrip(q: QuestionMsg): void {
    const box = this.stripBox(q);
    const text = this.questionText(box, q);
    this.layStrip(box, this.contentOf(q), [text], true);
  }

  private questionText(box: StripBox, q: QuestionMsg): Phaser.GameObjects.Text {
    const S = R.strip;
    return this.fitted(box.left + box.cell + S.pad, 0, q.text, box.w - box.cell - 2 * S.pad, S.maxH, S.maxPx, S.minPx, 0);
  }

  /** The strip's content height for `q`: worked out once from its text and the floor, kept until another question. */
  private contentOf(q: QuestionMsg): number {
    const key = `${q.n}\n${q.text}`;
    if (this.box?.key !== key) {
      const t = this.questionText(this.stripBox(q), q);
      this.box = { key, content: Math.max(t.height, this.floor()) };
      t.destroy();
    }
    return this.box.content;
  }

  /** The least content height: the left cell's, or the result's main line and minor line at their biggest letters. */
  private floor(): number {
    if (this.floorH === 0) {
      const main = label(this, 0, 0, 'Ag', { size: R.result.px, bold: true });
      const minor = label(this, 0, 0, 'Ag', { size: R.result.minor, typed: true });
      this.floorH = Math.max(R.strip.cellH, main.height + 6 + minor.height);
      main.destroy();
      minor.destroy();
    }
    return this.floorH;
  }

  /** The result in the question's box: both lines shrink together, never below `minPx`; the box grows only if they still do not fit. */
  private resultStrip(q: QuestionMsg, lines: { main: string; minor: string; good: boolean | null }): void {
    const S = R.strip;
    const box = this.stripBox(q);
    const width = box.w - box.cell - 2 * S.pad;
    const content = this.contentOf(q);
    let mainPx: number = R.result.px;
    let minorPx: number = R.result.minor;
    const main = wrapText(this, box.left + box.cell + S.pad, 0, lines.main, width, {
      size: mainPx, bold: true, originX: 0, color: lines.good === true ? UI.colors.good : lines.good === false ? UI.colors.danger : UI.colors.text,
    }).setOrigin(0, 0);
    const minor = wrapText(this, box.left + box.cell + S.pad, 0, lines.minor, width, { size: minorPx, typed: true, originX: 0 }).setOrigin(0, 0);
    while (main.height + 6 + minor.height > content && (mainPx > S.minPx || minorPx > S.minPx)) {
      mainPx = Math.max(S.minPx, mainPx - 2);
      minorPx = Math.max(S.minPx, minorPx - 2);
      main.setFontSize(mainPx);
      minor.setFontSize(minorPx);
    }
    this.layStrip(box, Math.max(content, main.height + 6 + minor.height), [main, minor], false);
  }

  /**
   * The strip runs along the bottom, clear of the anglers on the shore. A net question's stands `R.strip.barRoom`
   * higher, in the lead-in, the question and the reveal alike, over the empty water under the net, so the typing bar
   * does not cover it.
   */
  private stripBox(q: QuestionMsg): StripBox {
    const S = R.strip;
    return { left: (STAGE.w - S.w) / 2, w: S.w, cell: S.cell, lift: this.barLift(q), overSchool: q.kind === 'choice' };
  }

  private barLift(q: QuestionMsg | null): number {
    return q?.kind === 'fill' ? R.strip.barRoom : 0;
  }

  /** Puts the strip's panel, its texts and its bar, stacked; the hook round's strip sits under the player's own fish and the hooks. */
  private layStrip(box: StripBox, contentH: number, texts: Phaser.GameObjects.Text[], withBar: boolean): void {
    const S = R.strip;
    const h = contentH + 2 * S.pad;
    const top = STAGE.h - S.edge - box.lift - h;
    // The hook round's strip sits above the school but under the hooks, their lines and the player's own fish.
    const depth = box.overSchool ? LAYER.school + 1 : R.depth;
    this.putPanel(panel(this, box.left, top, box.w, h), depth);
    let y = top + S.pad + (contentH - texts.reduce((n, t) => n + t.height, 0) - (texts.length - 1) * 6) / 2;
    for (const t of texts) {
      t.setY(y);
      y += t.height + 6;
      this.putPanel(t, depth);
    }
    if (withBar) {
      this.bar = timeBar(this, box.left, top, box.w);
      this.putPanel(this.bar.object, depth + 0.25);
    }
    this.strip = { top, bottom: top + h, left: box.left, w: box.w };
  }

  /** A wrapped text whose letters shrink by 2 from `maxPx` toward `minPx` until it is no taller than `maxH`; never cut. */
  private fitted(x: number, y: number, text: string, width: number, maxH: number, maxPx: number, minPx: number, originX: number): Phaser.GameObjects.Text {
    const t = wrapText(this, x, y, text, width, { size: maxPx, typed: true, originX }).setOrigin(originX, 0);
    for (let px = maxPx; t.height > maxH && px > minPx;) {
      px = Math.max(minPx, px - 2);
      t.setFontSize(px);
    }
    return t;
  }

  private resultLines(s: RoomState, q: QuestionMsg, reveal: RevealMsg): { main: string; minor: string; good: boolean | null } {
    const answer = typeof reveal.right === 'number' ? q.options?.[reveal.right] ?? '' : reveal.right;
    const net = reveal.net === 'torn' ? 'The net tore and every fish swam free. ' : reveal.net === 'pulled' ? 'The net was pulled out with the class in it. ' : '';
    const minor = `${net}The answer: ${answer}`;
    const row = reveal.players.find(r => r.id === s.me);
    if (s.watching || !row) {
      const right = reveal.players.filter(r => r.outcome === 'right').length;
      const fastest = reveal.fastest ? s.players.find(p => p.id === reveal.fastest)?.name : null;
      return { main: `${right} of ${reveal.players.length} right${fastest ? `  ·  fastest: ${fastest}` : ''}`, minor, good: null };
    }
    const place = `You are ${ordinal(row.place)} of ${reveal.players.length}`;
    const main = row.outcome === 'right' ? `Right! +${row.gained} points.  ${place}`
      : row.outcome === 'wrong' ? `Wrong answer.  ${place}` : `No answer.  ${place}`;
    return { main, minor, good: row.outcome === 'right' };
  }

  // ---- The bar, the badge, the clock, the waits ----

  private drawHud(s: RoomState, phase: Phase | null, now: number, mine: MyAnswer | null, time: number): void {
    const q = s.question;
    const me = s.players.find(p => p.id === s.me) ?? null;
    const secs = (until: number): number => this.secs(until, now);
    let clock: string | null = null;
    if (q && phase === 'lead-in') clock = String(secs(q.opensAt));
    else if (q && phase === 'question') clock = clockText(secs(q.kind === 'fill' && s.clock ? s.clock.deadline : q.opensAt + q.clockMs));
    // No next moment is the last question's, or a pause held for after this one (a break comes first, then the wait).
    else if (q && phase === 'reveal' && s.reveal) clock = s.reveal.nextAt !== null ? `Next in ${secs(s.reveal.nextAt)}` : q.n >= q.of ? 'Last question' : 'Then a pause';
    else if (phase === 'break' && s.break && s.break.first !== true) clock = breakCounts(s) ? `Next question in ${secs(s.break.until)}` : 'Break';
    const word = this.startWordOf(s, phase, now);
    const pause = phase === 'paused' ? this.pauseWords(s, now, secs) : null;
    const key = JSON.stringify([
      s.status, phase, q?.n, s.watching, me?.place, me?.points, s.players.length, clock, s.count, pause, s.answered,
      mine, word, this.toast?.text, this.strip, this.pending, this.menu === null, this.closedAt !== null, s.notMember,
    ]);
    if (key === this.hudKey) return;
    // Each part has a name: one drawn again (the clock's tick) keeps its alpha, one that comes or goes fades (`fades`).
    this.hudUi = {};
    this.seconds = null;
    this.count = null;
    this.startText = null;
    this.hudKey = key;

    if (s.status.kind === 'over') {
      this.finalBoard(s.status);
      this.fades?.draw('hud', this.hudUi, time);
      return;
    }
    this.badge(s, q, me);
    if (menuAllowed(s, phase)) this.put(keepPress(this, 'settings', iconButton(this, R.back.x, R.barY, R.back.w, 'gear', () => this.toggleMenu(), R.menu.gearAlpha)), 'gear');

    if (pause !== null) this.board('pause', pause.text, pause.minor);
    else if (phase === 'ended') this.board('ended', 'The game is over.', 'The ranking is on its way.');
    else if (word !== null) this.startLetters(word);
    else if (phase === 'break' && clock) this.breakLine(clock);
    else if (q && this.strip && clock) {
      const cx = this.strip.left + R.strip.cell / 2;
      const mid = (this.strip.top + this.strip.bottom) / 2;
      const big = { size: R.strip.secondsPx, bold: true, color: UI.colors.text };
      if (phase === 'lead-in') {
        this.put(label(this, cx, mid - 36, 'Starts in', { size: R.small, bold: true, color: UI.colors.muted }), 'clock');
        this.seconds = this.put(label(this, cx, mid + 10, clock, big), 'clock');
      } else if (phase === 'question') {
        const count = s.count ? `${s.count.answered} of ${s.count.of} answered` : '';
        this.seconds = this.put(label(this, cx, count ? mid - 18 : mid, clock, big), 'clock');
        // A watching host's screen is the one the class sees: the count is as big as the clock allows.
        if (count) {
          const counted = this.put(label(this, cx, mid + 30, count, { size: s.watching ? R.text : R.small, bold: s.watching, color: s.watching ? UI.colors.text : UI.colors.muted }), 'clock');
          // "30 of 30 answered" is wider than the cell: it shrinks to fit, never past the strip's edge or the question
          const room = R.strip.cell - 2 * R.strip.pad;
          if (counted.width > room) counted.setScale(room / counted.width);
        }
      } else {
        this.put(label(this, cx, mid, clock, { size: R.small, bold: true, color: UI.colors.text }), 'clock');
      }
    }

    // What the engine says became of my answer: on its way until the server's word, sent once taken.
    if (q?.kind === 'fill' && phase === 'question' && mine !== null && mine.state !== 'not-taken') {
      const text = mine.text === null ? 'Your answer is in.' : `Your answer: ${mine.text}, ${mine.state === 'taken' ? 'sent' : 'sending…'}`;
      const left = this.strip?.left ?? (STAGE.w - R.strip.w) / 2;
      const room = this.strip?.w ?? R.strip.w;
      const w = Math.min(room, 200 + text.length * 14);
      this.put(plate(this, left + (room - w) / 2, STAGE.h - 84, w, 72, R.dark, 0.85, 0xffffff), 'mine');
      this.put(wrapText(this, left + room / 2, STAGE.h - 48, text, w - 40, { size: R.text, bold: true, color: UI.colors.onAccent, typed: true }), 'mine');
    }
    // Not a member of this question (joined late, or away when it opened): until its reveal ends.
    const late = s.status.kind === 'in-room' && q !== null && s.notMember === q.n && !s.watching;
    if (late && this.strip && (phase === 'lead-in' || phase === 'question' || phase === 'reveal')) {
      const N = R.lateLine;
      const y = this.strip.top - N.gap - N.h;
      this.put(plate(this, this.strip.left, y, N.w, N.h, R.dark, 0.78, 0xffffff), 'late');
      this.put(label(this, this.strip.left + N.w / 2, y + N.h / 2, 'You can answer the next question.', { size: R.small, bold: true, color: UI.colors.onAccent }), 'late');
    }
    // the host's command on its way, while the menu that shows it is closed
    const note = this.pendingWords(phase);
    if (note !== null && this.menu === null) {
      const N = R.pendingNote;
      this.put(plate(this, (STAGE.w - N.w) / 2, N.y, N.w, N.h, R.dark, 0.85, 0xffffff), 'note');
      this.put(label(this, STAGE.w / 2, N.y + N.h / 2, note, { size: R.small, bold: true, color: UI.colors.onAccent }), 'note');
    }
    if (this.toast) {
      // over the menu too: a refusal of what was pressed in it
      const T = R.toast;
      this.put(panel(this, (STAGE.w - T.w) / 2, T.y - T.h / 2, T.w, T.h), 'toast').setDepth(R.menu.depth + 5);
      this.put(wrapText(this, STAGE.w / 2, T.y, this.toast.text, T.w - 40, { size: R.small, color: UI.colors.danger, bold: true }), 'toast').setDepth(R.menu.depth + 5.5);
    }
    if (s.status.kind !== 'in-room') this.away(s.status);
    this.fades?.draw('hud', this.hudUi, time);
  }

  /**
   * Every frame: the bar's fraction and colour, and the seconds' colour and pulse. The fraction is 1 in the lead-in; while
   * the clock runs it is the time left over the question's whole time, a net question's end being its current deadline,
   * less `marginMs`, so it reaches 0 as the seconds do and never rises toward the same end.
   */
  private setBar(s: RoomState, phase: Phase | null, now: number, time: number): void {
    const q = s.question;
    const T = R.timeBar;
    const running = q !== null && phase === 'question';
    let fraction = 1;
    if (running) {
      // As the seconds count: empty when they read 0, and never up while counting to the same end (a later deadline is a new end).
      const end = q.kind === 'fill' && s.clock ? s.clock.deadline : q.opensAt + q.clockMs;
      fraction = q.clockMs > 0 ? Math.min(Math.max((end - now - R.marginMs) / q.clockMs, 0), 1) : 0;
      if (this.barLeft?.end === end) fraction = Math.min(fraction, this.barLeft.fraction);
      this.barLeft = { end, fraction };
    } else this.barLeft = null;
    this.bar?.set(fraction, timeColor(fraction));
    if (this.seconds?.active) {
      const low = running && fraction < T.quarter;
      const color = low ? UI.colors.danger : UI.colors.text;
      if (this.seconds.style.color !== color) this.seconds.setColor(color);
      this.seconds.setScale(low && motionOf(this) ? 1 + T.pulse.amp * Math.sin((time / T.pulse.ms) * 2 * Math.PI) : 1);
    }
  }

  // ---- The break's ranking board ----

  /**
   * The ranking board while the break lasts, drawn again only when its key (the break, the rows, what the reveal changed)
   * changes; every frame only sets the rows' y. With a change the rows start in the old order, hold `holdMs` from when
   * this break's board first showed, then ease to the new order over `slideMs`, by the scene's time. With none (a join
   * mid-break), or under reduced motion, they stand in place. It takes no press: nothing in it is interactive.
   */
  private boardFrame(s: RoomState, phase: Phase | null, time: number): void {
    if (!boardAllowed(s, phase) || s.break === null) {
      if (this.boardUi !== null) this.fades?.draw('board', {}, time);
      this.boardUi = null;
      this.boardKey = '';
      this.boardFor = null;
      return;
    }
    const rows = boardRows(s.players, s.me, s.change);
    const key = JSON.stringify([s.break.until, rows]);
    const prev = this.boardFor?.until === s.break.until ? this.boardFor : null;
    const shownAt = prev?.at ?? time;
    // Rows that stand in place for a break stay so: a motion switched back on mid-break does not send them back.
    const still = (prev?.still ?? false) || !motionOf(this);
    this.boardFor = { until: s.break.until, at: shownAt, still };
    let ui = this.boardUi;
    let redrawn = false;
    if (ui === null || key !== this.boardKey) {
      this.boardRows = rows;
      ui = this.boardUi = drawBoard(this, rows, R.depth);
      this.boardKey = key;
      redrawn = true;
    }
    const B = R.breakBoard;
    const slide = !still && rows.some(r => r.from !== null);
    const t = time - shownAt - B.holdMs;
    const k = slide ? Math.min(Math.max(t / B.slideMs, 0), 1) : 1;
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    // a row new to the board does not slide: it is drawn from the slide's end
    const over = !slide || t >= B.slideMs;
    // The board fades in and out as a whole (`board`); a row new to it fades in when the slide ends (`fresh`).
    const fresh = slide && over;
    if (redrawn || fresh !== this.boardFresh) {
      const freshParts = ui.rows.flatMap((row, i) => (fresh && rows[i].fresh ? row.parts.map(p => p.o) : []));
      const parts: Record<string, Phaser.GameObjects.GameObject[]> = { board: ui.objects.filter(o => !freshParts.includes(o)) };
      if (fresh) parts['fresh'] = freshParts;
      this.fades?.draw('board', parts, time);
      this.boardFresh = fresh;
    }
    ui.rows.forEach((row, i) => {
      const rest = rowTop(rows, i);
      const from = (slide ? rows[i].from : null) ?? rest;
      setRowTop(row, from + (rest - from) * e, over || !rows[i].fresh);
    });
  }

  /**
   * A pause and the waits the same message covers, worded so a host sees why the game waits: a host's own pause (up to
   * five minutes), the short wait after the game server restarted (seen first with half a minute or less to go), and
   * the wait for a player to connect (no end known).
   */
  private pauseWords(s: RoomState, now: number, secs: (until: number) => number): { text: string; minor: string | null } {
    const host = s.me !== null && s.me === s.host;
    if (s.pause === null) return { text: 'Resuming…', minor: null };
    const until = s.pause.until;
    if (until === null) {
      this.pauseSeen = null;
      return {
        text: 'Waiting for a player…',
        minor: host ? 'No question starts until a player is connected. A watching host does not count.' : 'The game goes on when a player connects.',
      };
    }
    if (this.pauseSeen?.until !== until) this.pauseSeen = { until, left: until - now };
    const left = mmss(secs(until));
    if (this.pauseSeen.left <= R.restartWaitMs) {
      return {
        text: `Starting again in ${left}`,
        minor: host ? 'The game server restarted. The game goes on from the next question, or now with Resume in the menu.'
          : 'The game server restarted. The game goes on from the next question.',
      };
    }
    return {
      text: `Paused  ·  back in ${left}`,
      minor: host ? 'Resume in the menu goes on now. The game also goes on by itself.' : 'The game goes on by itself.',
    };
  }

  // ---- The menu ----

  /** The gear opens the menu and closes it. */
  private toggleMenu(): void {
    if (this.ended || !this.visit) return;
    if (this.menu !== null) this.menu = null;
    else if (menuAllowed(this.visit.live.state, this.visit.live.phaseNow())) this.menu = { confirming: false };
  }

  /** Esc as the gear, but that it first takes back End game's question. A held key's repeats do nothing. */
  private escape(event?: KeyboardEvent): void {
    if (event?.repeat) return;
    if (this.menu?.confirming) this.menu = { confirming: false };
    else this.toggleMenu();
  }

  /**
   * The menu while it is open, drawn again only when what it shows changes; its clock line is set every frame. Each
   * host command shows its pending state, and no second press goes, until the state shows it done, its own refusal
   * comes or the connection is lost. End game asks first, in place.
   */
  private menuFrame(s: RoomState, phase: Phase | null, now: number, time: number): void {
    if (this.menu === null || !this.visit) {
      // the menu and its scrim fade out, taking no press from the moment it closed
      if (this.menuUi !== null) this.fades?.draw('menu', {}, time);
      this.menuUi = null;
      this.menuKey = '';
      return;
    }
    const q = s.question;
    const done = s.reveal?.n ?? (q ? q.n - 1 : 0);
    // a snapshot taken in a break or a pause holds no question: places or points say the game is under way
    const started = q === null && s.players.some(p => p.place !== null || p.points > 0);
    const paused = phase === 'paused';
    const model: MenuModel = {
      title: this.visit.room.quizTitle,
      caption: done > 0 ? `Standings after question ${done}` : started ? 'Standings' : 'No question finished yet',
      rows: standingRows(s.players, s.me, rowsThatFit()),
      host: s.me !== null && s.me === s.host,
      paused,
      pending: this.pending,
      resuming: paused && s.pause === null,
      note: this.pendingWords(phase),
      confirming: this.menu.confirming,
      sound: soundOf(this).on(),
    };
    const key = JSON.stringify(model);
    if (key !== this.menuKey || this.menuUi === null) {
      this.menuUi = drawMenu(this, model, {
        close: () => { this.menu = null; },
        pause: () => this.command('pause'),
        resume: () => this.command('resume'),
        endGame: () => {
          if (this.menu !== null && this.pending === null) this.menu = { confirming: true };
        },
        keepPlaying: () => {
          if (this.menu !== null) this.menu = { confirming: false };
        },
        confirmEnd: () => {
          if (this.menu !== null) this.menu = { confirming: false };
          if (!this.ended && this.pending === null && this.visit?.live.end()) this.pending = 'end';
        },
        quit: () => this.leave(),
        sound: () => { const sound = soundOf(this); sound.set(!sound.on()); },
      });
      this.fades?.draw('menu', { menu: this.menuUi.objects }, time);
      this.menuKey = key;
    }
    const line = this.menuLine(s, phase, now);
    if (this.menuUi.line.text !== line) this.menuUi.line.setText(line);
  }

  /** Under the menu's title: which question, and its clock as the screen counts it. */
  private menuLine(s: RoomState, phase: Phase | null, now: number): string {
    const q = s.question;
    if (q === null) {
      // a snapshot taken in a break or a pause holds no question
      if (phase === 'break' && s.break?.first === true) return 'The game is starting';
      if (phase === 'break' && s.break) return breakCounts(s) ? `Break  ·  next question in ${this.secs(s.break.until, now)}` : 'Break';
      if (phase === 'paused') return `Paused  ·  ${s.pause === null ? 'resuming…' : s.pause.until === null ? 'waiting for a player' : `back in ${mmss(this.secs(s.pause.until, now))}`}`;
      return 'Waiting for the first question';
    }
    const head = `Question ${q.n} of ${q.of}`;
    if (phase === 'lead-in') return `${head}  ·  starts in ${this.secs(q.opensAt, now)}`;
    if (phase === 'question') {
      const left = this.secs(q.kind === 'fill' && s.clock ? s.clock.deadline : q.opensAt + q.clockMs, now);
      return `${head}  ·  ${left < 60 ? `${left} s` : clockText(left)} left`;
    }
    if (phase === 'reveal' && s.reveal) {
      const next = s.reveal.nextAt !== null ? `next in ${this.secs(s.reveal.nextAt, now)}` : q.n >= q.of ? 'the last question' : 'then a pause';
      return `${head}  ·  the answer  ·  ${next}`;
    }
    if (phase === 'break' && s.break) return `After question ${q.n} of ${q.of}  ·  ${breakCounts(s) ? `next question in ${this.secs(s.break.until, now)}` : 'break'}`;
    if (phase === 'paused') return `After question ${q.n} of ${q.of}  ·  ${this.pauseLine(s, now)}`;
    return head;
  }

  private pauseLine(s: RoomState, now: number): string {
    if (s.pause === null) return 'resuming…';
    return s.pause.until === null ? 'waiting for a player' : `paused, back in ${mmss(this.secs(s.pause.until, now))}`;
  }

  /** A host's command on its way, worded. */
  private pendingWords(phase: Phase | null): string | null {
    if (this.pending === 'pause') return phase === 'reveal' || phase === 'break' ? 'Pausing before the next question' : 'Pausing after this question';
    if (this.pending === 'resume') return 'Resuming the game…';
    if (this.pending === 'end') return 'Ending the game for everyone…';
    return null;
  }

  private command(what: 'pause' | 'resume'): void {
    if (this.pending !== null || !this.visit || this.menu?.confirming) return;
    if (what === 'pause' ? this.visit.live.pause() : this.visit.live.resume()) this.pending = what;
  }

  /**
   * Whole seconds to `until` on the server's clock, as the screen counts: never up while it counts to the same moment,
   * since the server's clock, as this device estimates it, can step back a little just after joining. A new moment (a
   * later net deadline) may count up again.
   */
  private secs(until: number, now: number): number {
    const raw = Math.ceil((until - now - R.marginMs) / 1000);
    const v = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    const last = this.counted.get(until);
    const shown = last === undefined ? v : Math.min(last, v);
    if (this.counted.size > 16) this.counted.clear();
    this.counted.set(until, shown);
    return shown;
  }

  /**
   * The connection is gone for now: the stage keeps its last state, dimmed, and takes no tap; a board says so, with
   * Back, which a connection that never comes back (a bad token on a slow network) must not hide.
   */
  private away(status: Status): void {
    const B = R.board;
    const cx = STAGE.w / 2;
    const dim = plate(this, -8, -8, STAGE.w + 16, STAGE.h + 16, R.dark, R.away.dimAlpha, R.dark);
    dim.setInteractive(new Phaser.Geom.Rectangle(-8, -8, STAGE.w + 16, STAGE.h + 16), Phaser.Geom.Rectangle.Contains);
    this.put(dim, 'away').setDepth(R.depth + 10);
    const { text, minor } = boardWords(status);
    this.put(panel(this, cx - B.w / 2, B.y, B.w, B.h), 'away').setDepth(R.depth + 11);
    this.put(wrapText(this, cx, B.y + B.h * 0.28, text, B.w - 2 * UI.pad, { size: UI.font.heading, bold: true }), 'away').setDepth(R.depth + 11.5);
    if (minor) this.put(wrapText(this, cx, B.y + B.h * 0.5, minor, B.w - 2 * UI.pad, { size: R.small, color: UI.colors.muted }), 'away').setDepth(R.depth + 11.5);
    this.put(keepPress(this, 'board-back', button(this, cx, B.y + B.h * 0.78, 'Back', () => this.leave(), { w: 300, h: R.touch, quiet: true })), 'away').setDepth(R.depth + 11.5);
  }

  /**
   * The start countdown's word from the time left to the break's end on the server's clock: "3" over 3000 ms, "2" over 2000,
   * "1" over 1000, else "Let's go!"; null outside the first break. It never goes back up while it counts to the same end.
   */
  private startWordOf(s: RoomState, phase: Phase | null, now: number): string | null {
    if (phase !== 'break' || s.break === null || s.break.first !== true) return null;
    const left = s.break.until - now;
    const raw = left > 3000 ? 3 : left > 2000 ? 2 : left > 1000 ? 1 : 0;
    const n = this.startSeen?.until === s.break.until ? Math.min(raw, this.startSeen.n) : raw;
    this.startSeen = { until: s.break.until, n };
    return n === 0 ? "Let's go!" : String(n);
  }

  /** The countdown's big letters in the middle of the sea. */
  private startLetters(word: string): void {
    const K = R.startCount;
    // one name for every word: the countdown fades in and out as a whole, and each new word pops at full strength
    this.startText = this.put(label(this, STAGE.w / 2, K.y, word, { size: word.length === 1 ? K.px : K.goPx, bold: true, color: K.color }).setStroke(UI.colors.text, K.ink), 'start');
  }

  /** Every frame: a new word pops (its letters ease down to their size), none under reduced motion. */
  private startFrame(s: RoomState, phase: Phase | null, now: number, time: number): void {
    const word = this.startWordOf(s, phase, now);
    if (word !== this.startWord) {
      this.startWord = word;
      this.startAt = time;
    }
    if (!this.startText?.active) return;
    const K = R.startCount.pop;
    const k = Math.min(1, Math.max(0, (time - this.startAt) / K.ms));
    this.startText.setScale(motionOf(this) ? K.from + (1 - K.from) * (1 - (1 - k) ** 3) : 1);
  }

  /** The break's one line, quiet at the bottom of the open sea: no question shows. */
  private breakLine(text: string): void {
    const L = R.breakLine;
    this.put(plate(this, (STAGE.w - L.w) / 2, STAGE.h - R.strip.edge - L.h, L.w, L.h, R.dark, 0.6, 0xffffff), 'break-line');
    this.put(label(this, STAGE.w / 2, STAGE.h - R.strip.edge - L.h / 2, text, { size: R.small, bold: true, color: UI.colors.onAccent }), 'break-line');
  }

  /** The player's place, or "Watching" for a host who watches, with which question this is. */
  private badge(s: RoomState, q: QuestionMsg | null, me: RoomState['players'][number] | null): void {
    const B = R.badge;
    const left = B.x - B.w / 2;
    this.put(plate(this, left, 8, B.w, B.h + 16, R.dark, 0.78, 0xffffff), 'badge');
    if (q) this.put(label(this, B.x, 8 + 22, `Question ${q.n} of ${q.of}`, { size: R.small, bold: true, color: UI.colors.onAccent }), 'badge');
    if (s.watching || !me) {
      this.put(label(this, B.x, 8 + 66, 'Watching', { size: 34, bold: true, color: R.gold }), 'badge');
      this.put(label(this, B.x, 8 + 102, 'every fish shown', { size: R.small, color: UI.colors.onAccent }), 'badge');
      return;
    }
    const place = me.place === null ? '–' : ordinal(me.place);
    this.put(label(this, B.x, 8 + 62, `${place} of ${s.players.length}`, { size: 34, bold: true, color: R.gold }), 'badge');
    this.put(label(this, B.x, 8 + 100, `${me.points.toLocaleString('en-US')} points`, { size: R.small, color: UI.colors.onAccent }), 'badge');
  }

  /** A board under the name `part` (`pause`, `ended`, `final`): a board that changes only its words keeps its alpha. */
  private board(part: string, text: string, minor: string | null, action?: { caption: string; run: () => void }): Phaser.GameObjects.Text | null {
    const B = R.board;
    const cx = STAGE.w / 2;
    this.put(panel(this, cx - B.w / 2, B.y, B.w, B.h), part);
    this.put(wrapText(this, cx, B.y + B.h * (action ? 0.28 : minor ? 0.38 : 0.5), text, B.w - 2 * UI.pad, { size: UI.font.heading, bold: true }), part);
    const line = minor ? this.put(wrapText(this, cx, B.y + B.h * (action ? 0.5 : 0.64), minor, B.w - 2 * UI.pad, { size: R.small, color: UI.colors.muted }), part) : null;
    if (action) this.put(keepPress(this, `board-${action.caption}`, button(this, cx, B.y + B.h * 0.78, action.caption, action.run, { w: 300, h: R.touch })), part);
    return line;
  }

  /**
   * The visit is over for another reason than the game's end: the shared words (`over.ts`) and the one thing that helps,
   * else Back on the board itself (a closed room, a refusal): the corner's Back alone is too easy to miss.
   */
  private finalBoard(status: Status): void {
    const { text, minor, action } = boardWords(status);
    const visit = this.visit;
    if (this.closedAt !== null) {
      // a close seen by a player: the host's own words only when the server says the host closed it, else the shared ones;
      // the count is set every frame, never drawn again
      const byHost = status.kind === 'over' && status.reason === HOST_CLOSED;
      this.count = this.board('final', byHost ? HOST_CLOSED : text, countWords(R.hostEndMs / 1000), { caption: 'Back', run: () => this.leave() });
      return;
    }
    this.board('final', text, minor, action
      ? { caption: action.caption, run: () => runBoardAction(this, action.kind, visit, visit?.room ?? null) }
      : { caption: 'Back', run: () => this.leave() });
  }

  /**
   * Asks for the course's room once, then waits for the next write of `data.room`: a room starts the Lobby on it (a new
   * visit), none goes Home with "The room was closed.", and no write within `NET.roomCheckMs` goes Home, which reads the
   * room again. True once the scene has left.
   */
  private toNextRoom(time: number): boolean {
    if (this.nextRoom === null) {
      const bridge = bridgeOf(this);
      const before = bridge.data.room;
      const ask: { since: number; room?: FisherRoom | null; off: () => void } = { since: time, off: () => undefined };
      // only noted here: the scene acts on it in `update`, never inside the bridge's callback
      ask.off = bridge.onDataChanged(data => {
        if (data.room !== before && ask.room === undefined) ask.room = data.room;
      });
      this.nextRoom = ask;
      bridge.intent('refreshRoom');
    }
    const { room, since } = this.nextRoom;
    if (room === undefined && time - since < NET.roomCheckMs) return false;
    this.dropNextRoom();
    this.leaving = true;
    if (room) {
      this.scene.start(SCENE.lobby, { room });
      return true;
    }
    visitsOf(this).end();
    this.scene.start(SCENE.home, room === null ? { fresh: false, notice: 'The room was closed.' } : { fresh: false });
    return true;
  }

  private dropNextRoom(): void {
    this.nextRoom?.off();
    this.nextRoom = null;
  }

  /** Quit, or a board's Back: the visit ends here, then Home, which reads the room again. */
  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    visitsOf(this).end();
    this.scene.start(SCENE.home, { fresh: false });
  }

  /** A text goes half a step above the panel or plate it sits on, whichever was made first. `part` names it for `fades`. */
  private put<T extends Drawn>(o: T, part: string): T {
    o.setDepth(o instanceof Phaser.GameObjects.Text ? R.depth + 0.5 : R.depth);
    (this.hudUi[part] ??= []).push(o);
    return o;
  }

  private putPanel<T extends Drawn>(o: T, depth: number = R.depth): T {
    o.setDepth(o instanceof Phaser.GameObjects.Text ? depth + 0.5 : depth);
    (this.panelUi['box'] ??= []).push(o);
    return o;
  }
}

/**
 * Whether a break counts down to the next question. The server does not say a Pause is set: it shows as a reveal with
 * no next moment before a question that is not the last, and then the break ends in the pause, so that break shows no
 * number. A break joined from a snapshot (no reveal) or paused within still counts: the game cannot know.
 */
function breakCounts(s: RoomState): boolean {
  const q = s.question;
  return !(q !== null && s.reveal !== null && s.reveal.n === q.n && s.reveal.nextAt === null && q.n < q.of);
}

/** The line under a notice that takes a player Home by itself. */
export function countWords(n: number): string {
  return `Back to Home in ${n}`;
}

/** The ranking board shows over a break and nowhere else, never over a final board nor the start countdown. */
function boardAllowed(s: RoomState, phase: Phase | null): boolean {
  return phase === 'break' && s.break !== null && s.break.first !== true && s.status.kind !== 'over';
}

/** The menu opens only over a game in play: connected, not ended. */
function menuAllowed(s: RoomState, phase: Phase | null): boolean {
  return s.status.kind === 'in-room' && s.ended === null && phase !== 'ended';
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st… */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

/** Seconds as "12" or "1:05". */
function clockText(secs: number): string {
  return secs < 60 ? String(secs) : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** Seconds as "m:ss" always, for a pause's end: "0:20", "4:59". */
function mmss(secs: number): string {
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
