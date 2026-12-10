import Phaser from 'phaser';
import { AnswerField, openAnswerField } from '../answer-field';
import { C } from '../constants';
import { motionOf, upright } from '../device';
import type { MyAnswer } from '../engine/connection';
import { RoomState, Status } from '../engine/room';
import { Phase, QuestionMsg, RevealMsg, spotUsed } from '../engine/wire';
import { LAYER } from '../look/layers';
import { button, iconButton, label, panel, plate, setupStage, wrapText } from '../look/ui';
import { RoomVisit, visitsOf } from '../visit';
import { DRAFT_KEY, SCENE } from './keys';
import { BROKEN } from './guard';
import { keepPress, pressableNow } from './press';
import { boardWords, runBoardAction } from './over';
import type { RankingStart } from './ranking';
import { drawMenu, MenuDrawn, MenuModel, rowsThatFit, standingRows } from './round-menu';
import { RoundStage } from './round-stage';
import { stagePoint } from './sea-view';

const UI = C.ui;
const R = C.round;
const STAGE = UI.stage;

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
  /** The net round's typing bar while it shows. */
  field: AnswerField | null = null;
  /** What was typed when the bar left with question `n` still mine to answer: it comes back in the bar. Nothing else of the answer is kept here: the engine has it (`myAnswer`). */
  private draft: { n: number; text: string } | null = null;
  /** The host's command on its way: cleared by the state that shows it done, its own refusal, or the connection lost. */
  pending: HostPending | null = null;
  /** The menu while it is open; `confirming` while End game asks "End the game for everyone?" in it. */
  menu: { confirming: boolean } | null = null;
  private menuUi: MenuDrawn | null = null;
  private menuKey = '';
  /** The first time each pause's end was seen, and how far off it was then: a short wait is the one after a restart. */
  private pauseSeen: { until: number; left: number } | null = null;
  private toast: { text: string; until: number } | null = null;
  private panelUi: Drawn[] = [];
  private hudUi: Drawn[] = [];
  private panelKey = '';
  private hudKey = '';
  /** The bottom of the lead-in's question panel, where its countdown goes. */
  private leadBottom = 0;
  /** The question strip's box while it shows: the clock and the count sit in its left cell. */
  private strip: { top: number; bottom: number; left: number; w: number } | null = null;
  private ended = true;
  /** The last second each countdown showed, by the server time it counts to. */
  private readonly counted = new Map<number, number>();

  constructor() {
    super(SCENE.round);
  }

  create(): void {
    setupStage(this);
    this.ended = false;
    this.visit = visitsOf(this).current;
    this.stage = new RoundStage(this);
    this.field = null;
    // what was typed before Play here (another visit to the same room) comes back in the bar
    const kept = this.registry.get(DRAFT_KEY) as { room: string; n: number; text: string } | undefined;
    this.registry.remove(DRAFT_KEY);
    this.draft = kept && kept.room === this.visit?.room.id ? { n: kept.n, text: kept.text } : null;
    this.toast = null;
    this.pending = null;
    this.menu = null;
    this.menuUi = null;
    this.menuKey = '';
    this.pauseSeen = null;
    this.panelUi = [];
    this.hudUi = [];
    this.panelKey = '';
    this.hudKey = '';
    this.strip = null;
    this.counted.clear();
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.tapSea, this);
    this.input.keyboard?.on('keydown-ESC', this.escape, this);
    // a game stopped by an error (`guard.ts`) takes no answer
    this.game.events.once(BROKEN, this.closeField, this);
    const end = (): void => {
      this.game.events.off(BROKEN, this.closeField, this);
      this.input.keyboard?.off('keydown-ESC', this.escape, this);
      if (!this.ended && this.draft && this.visit) this.registry.set(DRAFT_KEY, { room: this.visit.room.id, ...this.draft });
      this.ended = true;
      this.menu = null;
      this.closeField();
      this.stage?.destroy();
      this.stage = null;
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, end);
    this.events.once(Phaser.Scenes.Events.DESTROY, end);
    this.update(this.time.now);
  }

  override update(time: number): void {
    if (this.ended) return;
    const visit = this.visit;
    if (!visit) {
      this.scene.start(SCENE.home, { fresh: false });
      return;
    }
    const s = visit.live.state;
    // The engine keeps the ranking through the server's close that follows `ended`.
    if (s.ended !== null) {
      const start: RankingStart = { title: visit.room.quizTitle, early: s.ended.early, rows: s.ended.ranking, me: s.me, saved: false };
      this.scene.start(SCENE.ranking, start);
      return;
    }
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
    this.stage?.frame(s, now, phase, time, motionOf(this));
    this.syncField(s, phase, visit);
    this.drawPanel(s, phase);
    this.drawHud(s, phase, now, visit.live.myAnswer());
    this.menuFrame(s, phase, now);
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
  private syncField(s: RoomState, phase: Phase | null, visit: RoomVisit): void {
    const q = s.question;
    const wanted = !visit.isClosed && s.status.kind === 'in-room' && !upright(this) && this.menu === null && visit.live.canAnswer();
    const mine = visit.live.myAnswer();
    if (wanted && !this.field && q) {
      const host = this.game.canvas?.parentElement ?? document.body;
      const lost = mine?.state === 'not-taken' ? mine.text ?? '' : '';
      this.field = openAnswerField(host, {
        initial: this.draft?.n === q.n ? this.draft.text : lost,
        question: q.text,
        send: text => !this.ended && this.visit !== null && this.visit.live.answer(text),
      });
      this.draft = null;
    } else if (!wanted && this.field) {
      // Taken away with nothing of mine taken or on its way (a drop, the phone turned, the menu): keep what was typed.
      if (q && phase === 'question' && (mine === null || mine.state === 'not-taken')) this.draft = { n: q.n, text: this.field.input.value };
      this.closeField();
    }
    if (this.draft !== null && (q === null || q.n !== this.draft.n)) this.draft = null;
  }

  private closeField(): void {
    this.field?.remove();
    this.field = null;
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
    if (hook >= 0 && hook < sea.hooks.length) this.visit.live.tap({ hook });
    else if (p.y >= C.sea.waterline) this.visit.live.tap({ x, y });
  }

  // ---- The question's panel, the strip, the reveal's line ----

  private drawPanel(s: RoomState, phase: Phase | null): void {
    const q = s.question;
    const inGame = s.status.kind === 'in-room' || s.status.kind === 'reconnecting';
    const mode = !inGame || !q ? 'none'
      : phase === 'lead-in' ? 'lead'
        : phase === 'question' ? 'strip'
          : phase === 'reveal' && s.reveal && s.reveal.n === q.n ? 'result' : 'none';
    const key = JSON.stringify([mode, q?.n, q?.text, mode === 'result' ? this.resultLines(s, q!, s.reveal!) : null]);
    if (key === this.panelKey) return;
    for (const o of this.panelUi) o.destroy();
    this.panelUi = [];
    this.strip = null;
    if (q && mode === 'lead') this.leadPanel(q);
    else if (q && mode === 'strip') this.questionStrip(q);
    else if (q && mode === 'result') this.resultStrip(q, this.resultLines(s, q, s.reveal!));
    this.panelKey = key;
  }

  /** While people read: a cream panel under the shore, as tall as the question needs, its letters as big as fit. */
  private leadPanel(q: QuestionMsg): void {
    const L = R.lead;
    const inner = L.w - 2 * L.pad;
    const head = L.headPx * 1.5;
    const foot = R.text * 1.8;
    const text = this.fitted(STAGE.w / 2, 0, q.text, inner, L.maxH - head - foot - 2 * L.pad, L.maxPx, L.minPx, 0.5);
    const h = 2 * L.pad + head + text.height + foot;
    const top = L.y;
    this.putPanel(panel(this, (STAGE.w - L.w) / 2, top, L.w, h));
    this.putPanel(label(this, STAGE.w / 2, top + L.pad + head / 2, `Question ${q.n} of ${q.of}`, { size: L.headPx, bold: true, color: UI.colors.muted }));
    text.setPosition(STAGE.w / 2, top + L.pad + head);
    this.putPanel(text);
    this.leadBottom = top + h - L.pad - foot / 2;
  }

  /** While the clock runs: the question whole in a strip, its clock and count in a left cell. */
  private questionStrip(q: QuestionMsg): void {
    const box = this.stripBox(q, true);
    const text = this.fitted(box.left + box.cell + R.strip.pad, 0, q.text, box.w - box.cell - 2 * R.strip.pad, R.strip.maxH, R.strip.maxPx, R.strip.minPx, 0);
    this.layStrip(box, Math.max(text.height, R.text * 2.6), [text]);
  }

  private resultStrip(q: QuestionMsg, lines: { main: string; minor: string; good: boolean | null }): void {
    const box = this.stripBox(q, false);
    const width = box.w - box.cell - 2 * R.strip.pad;
    const main = wrapText(this, box.left + box.cell + R.strip.pad, 0, lines.main, width, {
      size: R.result.px, bold: true, originX: 0, color: lines.good === true ? UI.colors.good : lines.good === false ? UI.colors.danger : UI.colors.text,
    }).setOrigin(0, 0);
    const minor = this.fitted(box.left + box.cell + R.strip.pad, 0, lines.minor, width, R.strip.maxH, R.result.minor, R.strip.minPx, 0);
    this.layStrip(box, main.height + 6 + minor.height, [main, minor]);
  }

  /**
   * The strip runs along the bottom, clear of the anglers on the shore. While a net
   * question is open it stands `R.strip.barRoom` higher, over the empty water under the net, so the typing bar does
   * not cover it.
   */
  private stripBox(q: QuestionMsg, open: boolean): StripBox {
    const S = R.strip;
    return { left: (STAGE.w - S.w) / 2, w: S.w, cell: S.cell, lift: this.barLift(q, open), overSchool: q.kind === 'choice' };
  }

  private barLift(q: QuestionMsg | null, open: boolean): number {
    return q?.kind === 'fill' && open ? R.strip.barRoom : 0;
  }

  /** Puts the strip's panel and its texts, stacked; the hook round's strip sits under the player's own fish and the hooks. */
  private layStrip(box: StripBox, contentH: number, texts: Phaser.GameObjects.Text[]): void {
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

  private drawHud(s: RoomState, phase: Phase | null, now: number, mine: MyAnswer | null): void {
    const q = s.question;
    const me = s.players.find(p => p.id === s.me) ?? null;
    const secs = (until: number): number => this.secs(until, now);
    let clock: string | null = null;
    if (q && phase === 'lead-in') clock = `Starts in ${secs(q.opensAt)}`;
    else if (q && phase === 'question') clock = clockText(secs(q.kind === 'fill' && s.clock ? s.clock.deadline : q.opensAt + q.clockMs));
    // No next moment is the last question's, or a pause held for after this one (a break comes first, then the wait).
    else if (q && phase === 'reveal' && s.reveal) clock = s.reveal.nextAt !== null ? `Next in ${secs(s.reveal.nextAt)}` : q.n >= q.of ? 'Last question' : 'Then a pause';
    else if (phase === 'break' && s.break) clock = breakCounts(s) ? `Next question in ${secs(s.break.until)}` : 'Break';
    const pause = phase === 'paused' ? this.pauseWords(s, now, secs) : null;
    const key = JSON.stringify([
      s.status, phase, q?.n, s.watching, me?.place, me?.points, s.players.length, clock, s.count, pause, s.answered,
      mine, this.toast?.text, this.strip, this.leadBottom, this.pending, this.menu === null,
    ]);
    if (key === this.hudKey) return;
    for (const o of this.hudUi) o.destroy();
    this.hudUi = [];

    if (s.status.kind === 'over') {
      this.finalBoard(s.status);
      this.hudKey = key;
      return;
    }
    this.badge(s, q, me);
    if (menuAllowed(s, phase)) this.put(keepPress(this, 'settings', iconButton(this, R.back.x, R.barY, R.back.w, 'gear', () => this.toggleMenu(), R.menu.gearAlpha)));

    if (pause !== null) this.board(pause.text, pause.minor);
    else if (phase === 'ended') this.board('The game is over.', 'The ranking is on its way.');
    else if (phase === 'break' && clock) this.breakLine(clock);
    else if (q && phase === 'lead-in' && clock) {
      this.put(label(this, STAGE.w / 2, this.leadBottom, `${clock}  ·  ${q.kind === 'choice' ? 'then tap the hook of your answer' : 'then type your answer'}`, { size: R.text, bold: true, color: UI.colors.text }));
    } else if (q && this.strip && clock) {
      const cx = this.strip.left + R.strip.cell / 2;
      const mid = (this.strip.top + this.strip.bottom) / 2;
      const count = s.count ? `${s.count.answered} of ${s.count.of} answered` : '';
      this.put(label(this, cx, count && phase === 'question' ? mid - 18 : mid, clock, { size: phase === 'question' ? 40 : R.small, bold: true, color: UI.colors.text }));
      // A watching host's screen is the one the class sees: the count is as big as the clock allows.
      if (count && phase === 'question') {
        const counted = this.put(label(this, cx, mid + 24, count, { size: s.watching ? R.text : R.small, bold: s.watching, color: s.watching ? UI.colors.text : UI.colors.muted }));
        // "30 of 30 answered" is wider than the cell: it shrinks to fit, never past the strip's edge or the question
        const room = R.strip.cell - 2 * R.strip.pad;
        if (counted.width > room) counted.setScale(room / counted.width);
      }
    }

    // What the engine says became of my answer: on its way until the server's word, sent once taken.
    if (q?.kind === 'fill' && phase === 'question' && mine !== null && mine.state !== 'not-taken') {
      const text = mine.text === null ? 'Your answer is in.' : `Your answer: ${mine.text}, ${mine.state === 'taken' ? 'sent' : 'sending…'}`;
      const left = this.strip?.left ?? (STAGE.w - R.strip.w) / 2;
      const room = this.strip?.w ?? R.strip.w;
      const w = Math.min(room, 200 + text.length * 14);
      this.put(plate(this, left + (room - w) / 2, STAGE.h - 84, w, 72, R.dark, 0.85, 0xffffff));
      this.put(wrapText(this, left + room / 2, STAGE.h - 48, text, w - 40, { size: R.text, bold: true, color: UI.colors.onAccent, typed: true }));
    }
    // the host's command on its way, while the menu that shows it is closed
    const note = this.pendingWords(phase);
    if (note !== null && this.menu === null) {
      const N = R.pendingNote;
      this.put(plate(this, (STAGE.w - N.w) / 2, N.y, N.w, N.h, R.dark, 0.85, 0xffffff));
      this.put(label(this, STAGE.w / 2, N.y + N.h / 2, note, { size: R.small, bold: true, color: UI.colors.onAccent }));
    }
    if (this.toast) {
      // over the menu too: a refusal of what was pressed in it
      const T = R.toast;
      this.put(panel(this, (STAGE.w - T.w) / 2, T.y - T.h / 2, T.w, T.h)).setDepth(R.menu.depth + 5);
      this.put(wrapText(this, STAGE.w / 2, T.y, this.toast.text, T.w - 40, { size: R.small, color: UI.colors.danger, bold: true })).setDepth(R.menu.depth + 5.5);
    }
    if (s.status.kind !== 'in-room') this.away(s.status);
    this.hudKey = key;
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
  private menuFrame(s: RoomState, phase: Phase | null, now: number): void {
    if (this.menu === null || !this.visit) {
      if (this.menuUi !== null) for (const o of this.menuUi.objects) o.destroy();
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
    };
    const key = JSON.stringify(model);
    if (key !== this.menuKey || this.menuUi === null) {
      if (this.menuUi !== null) for (const o of this.menuUi.objects) o.destroy();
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
      });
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
    this.put(dim).setDepth(R.depth + 10);
    const { text, minor } = boardWords(status);
    this.put(panel(this, cx - B.w / 2, B.y, B.w, B.h)).setDepth(R.depth + 11);
    this.put(wrapText(this, cx, B.y + B.h * 0.28, text, B.w - 2 * UI.pad, { size: UI.font.heading, bold: true })).setDepth(R.depth + 11.5);
    if (minor) this.put(wrapText(this, cx, B.y + B.h * 0.5, minor, B.w - 2 * UI.pad, { size: R.small, color: UI.colors.muted })).setDepth(R.depth + 11.5);
    this.put(keepPress(this, 'board-back', button(this, cx, B.y + B.h * 0.78, 'Back', () => this.leave(), { w: 300, h: R.touch, quiet: true }))).setDepth(R.depth + 11.5);
  }

  /** The break's one line, quiet at the bottom of the open sea: no question shows. */
  private breakLine(text: string): void {
    const L = R.breakLine;
    this.put(plate(this, (STAGE.w - L.w) / 2, STAGE.h - R.strip.edge - L.h, L.w, L.h, R.dark, 0.6, 0xffffff));
    this.put(label(this, STAGE.w / 2, STAGE.h - R.strip.edge - L.h / 2, text, { size: R.small, bold: true, color: UI.colors.onAccent }));
  }

  /** The player's place, or "Watching" for a host who watches, with which question this is. */
  private badge(s: RoomState, q: QuestionMsg | null, me: RoomState['players'][number] | null): void {
    const B = R.badge;
    const left = B.x - B.w / 2;
    this.put(plate(this, left, 8, B.w, B.h + 16, R.dark, 0.78, 0xffffff));
    if (q) this.put(label(this, B.x, 8 + 22, `Question ${q.n} of ${q.of}`, { size: R.small, bold: true, color: UI.colors.onAccent }));
    if (s.watching || !me) {
      this.put(label(this, B.x, 8 + 66, 'Watching', { size: 34, bold: true, color: R.gold }));
      this.put(label(this, B.x, 8 + 102, 'every fish shown', { size: R.small, color: UI.colors.onAccent }));
      return;
    }
    const place = me.place === null ? '–' : ordinal(me.place);
    this.put(label(this, B.x, 8 + 62, `${place} of ${s.players.length}`, { size: 34, bold: true, color: R.gold }));
    this.put(label(this, B.x, 8 + 100, `${me.points.toLocaleString('en-US')} points`, { size: R.small, color: UI.colors.onAccent }));
  }

  private board(text: string, minor: string | null, action?: { caption: string; run: () => void }): void {
    const B = R.board;
    const cx = STAGE.w / 2;
    this.put(panel(this, cx - B.w / 2, B.y, B.w, B.h));
    this.put(wrapText(this, cx, B.y + B.h * (action ? 0.28 : minor ? 0.38 : 0.5), text, B.w - 2 * UI.pad, { size: UI.font.heading, bold: true }));
    if (minor) this.put(wrapText(this, cx, B.y + B.h * (action ? 0.5 : 0.64), minor, B.w - 2 * UI.pad, { size: R.small, color: UI.colors.muted }));
    if (action) this.put(keepPress(this, `board-${action.caption}`, button(this, cx, B.y + B.h * 0.78, action.caption, action.run, { w: 300, h: R.touch })));
  }

  /**
   * The visit is over for another reason than the game's end: the shared words (`over.ts`) and the one thing that helps,
   * else Back on the board itself (a closed room, a refusal): the corner's Back alone is too easy to miss.
   */
  private finalBoard(status: Status): void {
    const { text, minor, action } = boardWords(status);
    const visit = this.visit;
    this.board(text, minor, action
      ? { caption: action.caption, run: () => runBoardAction(this, action.kind, visit, visit?.room ?? null) }
      : { caption: 'Back', run: () => this.leave() });
  }

  /** Quit, or a board's Back: the visit ends here, then Home, which reads the room again. */
  private leave(): void {
    visitsOf(this).end();
    this.scene.start(SCENE.home, { fresh: false });
  }

  /** A text goes half a step above the panel or plate it sits on, whichever was made first. */
  private put<T extends Drawn>(o: T): T {
    o.setDepth(o instanceof Phaser.GameObjects.Text ? R.depth + 0.5 : R.depth);
    this.hudUi.push(o);
    return o;
  }

  private putPanel<T extends Drawn>(o: T, depth: number = R.depth): T {
    o.setDepth(o instanceof Phaser.GameObjects.Text ? depth + 0.5 : depth);
    this.panelUi.push(o);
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
