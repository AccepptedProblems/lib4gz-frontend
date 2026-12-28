import Phaser from 'phaser';
import { C } from '../constants';
import { Player, RoomState } from '../engine/room';
import { positionAt, slotPoint } from '../engine/swim';
import { Phase, Point, QuestionMsg, RevealMsg, RevealRow, spotUsed, usedHooks } from '../engine/wire';
import { Angler, AnglerPose, anglerOffset, createAngler } from '../look/angler';
import { createFish, depthOf, Fish, LABEL_DEPTH, sizeOf } from '../look/fish';
import { createHook, fitTags, Hook, HookMode, TagFit, TagRow, tagWideAt } from '../look/hook';
import { posed } from '../look/ink';
import { LAYER } from '../look/layers';
import { createLurker, createPuff, createTentacle, Lurker, Puff, Tentacle } from '../look/lurker';
import { createMark, createNet, Mark, Net, PACK_SCALE, packFish } from '../look/net';
import { createSea, Sea } from '../look/sea';
import { label } from '../look/ui';

const R = C.round;
const STAGE = C.ui.stage;
/** Half a plain fish's drawn length, stage units: a fish stays this times its growth and scale in from the stage's sides. */
const HALF_FISH = 48 * C.fish.scale;
/** How much bigger the fish in a pulled sack may be drawn when few, largest first; the biggest stays the biggest. */
const SACK_GROW = [2, 1.75, 1.5, 1.25] as const;
/** The largest growth times that factor a fish in the sack may reach. */
const SACK_MAX = 3.6;
/** A watching host sees a fish that has not picked a hook yet this faint: the rest have answered. */
const WAITING_ALPHA = 0.5;
/** A fish's name in a net round: just over the net's mesh. */
export const NET_LABEL_DEPTH = LAYER.net + 1;

export interface TagBox { left: number; right: number; top: number; bottom: number }

/** A tag's move off its hook's place: along x and y, and a scale about its foot (the pointer's tip), 1 but in absurd cases. */
export interface TagMove { dx: number; dy: number; k: number }

export const NO_MOVE: TagMove = { dx: 0, dy: 0, k: 1 };

/**
 * The room a hook's tag is fitted in, as the scene gives it: as wide as `tagWideAt` allows, and under the top bar's
 * bottom where a tag that wide would reach under Back or the badge.
 */
export function hookRoom(x: number, hookXs: readonly number[]): { wide: number; top: number | undefined } {
  const wide = tagWideAt(x, hookXs);
  const underBar = x - wide / 2 < R.back.x + R.back.w / 2 || x + wide / 2 > R.badge.x - R.badge.w / 2;
  return { wide, top: underBar ? R.barBottom : undefined };
}

/** One question's answers as equal tags, in the least room any hook that carries one has: `answers[i]` hangs at `points[i]`. */
export function fitRow(answers: readonly string[], points: readonly Point[]): TagRow {
  const xs = points.map(p => p.x);
  const rooms = points.filter((_, i) => (answers[i] ?? '').trim() !== '').map(p => ({ y: p.y, ...hookRoom(p.x, xs) }));
  return fitTags(answers, C.tag.maxW, {
    height: Math.min(...rooms.map(r => r.y - C.tag.lift - (r.top ?? C.tag.edge))),
    wide: Math.min(...rooms.map(r => r.wide)),
  });
}

/**
 * Where a hook's tag goes so an answer is never hidden under Back or the badge, nor off the stage. `box` is the tag as
 * its hook at `x` puts it, `wide` the hook's room (`tagWideAt`). First the free room: a tag that reaches the top bar's
 * height and runs under Back or the badge moves sideways, inward, just clear of it, if it stays inside its room. Else,
 * last, its top comes down to the bar's bottom (to the stage's top edge when clear of both) and it grows down over
 * the water; one taller than all the stage below that is scaled down to fit, whole. `level`: its row overflows, so it
 * comes down as far as a tag under the bar does, and the row stays equal.
 */
export function tagShift(box: TagBox, x: number, wide: number, level = false): TagMove {
  const T = C.tag;
  const backRight = R.back.x + R.back.w / 2 + T.edge;
  const badgeLeft = R.badge.x - R.badge.w / 2 - T.edge;
  const slack = Math.max(0, (wide - (box.right - box.left)) / 2 - Math.abs((box.left + box.right) / 2 - x));
  let dx = 0;
  let under = level;
  if (!level && box.top < R.barBottom) {
    if (box.left < backRight) {
      const need = backRight - box.left;
      if (need <= slack) dx = need; else under = true;
    } else if (box.right > badgeLeft) {
      const need = box.right - badgeLeft;
      if (need <= slack) dx = -need; else under = true;
    }
  }
  const limit = under ? R.barBottom : T.edge;
  if (box.top >= limit) return { dx, dy: 0, k: 1 };
  const h = box.bottom - box.top;
  const k = Math.min(1, (STAGE.h - T.edge - limit) / h);
  return { dx, dy: limit + h * k - box.bottom, k };
}

/** `box` (its hook at `x`) after `move`. */
export function movedBox(box: TagBox, x: number, move: TagMove): TagBox {
  const { dx, dy, k } = move;
  return { left: x + dx + (box.left - x) * k, right: x + dx + (box.right - x) * k, top: box.bottom + dy - (box.bottom - box.top) * k, bottom: box.bottom + dy };
}

interface Shown {
  view: Fish;
  look: string;
  /** Where the fish is shown now, in stage units; null before its first frame. */
  at: Point | null;
  facing: 1 | -1;
  /** What the view was last told, so it is told only of a change. */
  streak: number;
  rainbow: boolean;
  slimed: boolean;
  nameShown: boolean;
  /** The player is connected; and, for a watching host in an open hook question, whether it has picked a hook. */
  connected: boolean;
  alpha: number;
  /** The points a right answer gained, floating over the fish at the reveal. */
  gain: Phaser.GameObjects.Text | null;
  /** What placed it last frame (the phase, and a jellyfish's hold): a change swims it to its new place fast. */
  placedBy: string;
  /** Swimming fast to a place a change of phase gave it; exact on it once there. */
  catching: boolean;
  /** Held on the question box's top edge. */
  lifted: boolean;
  /** Drawn without its scale lines. */
  bare: boolean;
}

/** What one tentacle takes at a reveal: the players it brings to its hold, one or, in a big class, a few. */
interface Catch {
  /** The spot whose jellyfish takes them. */
  hook: number;
  ids: string[];
  /** The bunch's size against a plain fish, for the tentacle's coil. */
  size: number;
  tentacle: Tentacle | null;
}

/** What one reveal decided for the drawings, worked out once when it is first shown. */
interface RevealPlan {
  n: number;
  /** The scene's time it was first shown. */
  at: number;
  /** Where each fish stood then, and its streak before the reveal: a fish with no hook stays there. */
  from: Map<string, Point>;
  before: Map<string, number>;
  /** Hooks a wrong fish bit: reeled up with their fish. */
  reeled: Set<number>;
  /** Net round, pulled: where each fish goes in the sack at rest, by id. */
  packed: Map<string, { x: number; y: number; scale: number }>;
  /** Hook round: what the jellyfish take, and where each player taken is held and how big it is drawn there. */
  catches: Catch[];
  held: Map<string, { by: Catch; x: number; y: number; scale: number }>;
  /** Hook round: each right fish's points in a column beside the right hook, most first (the fish under it leave no room for them). */
  gains: Map<string, { x: number; y: number; left: boolean }>;
}

/**
 * Everything drawn in the sea of a round: the sea and shore, the four anglers and their hooks with the answers on
 * tags (an angler whose spot the question does not use rests, idle, with no hook), a fish per roster player, the
 * jellyfish that wait under the answers, the net and the ring. Driven every frame by the room's state at the server's time;
 * it never decides what the server takes. Where a fish is: its server swim, in every phase, a fish that bit a hook
 * included (the server gives it its place under the hook); but in a reveal a fish with no bite stays where it was, and
 * the sack, a net question's net and a jellyfish's tentacle hold a fish: places the scene works out and eases
 * toward. A swim far from where the fish shows (a reveal's end) is swum to fast, not jumped to.
 */
export class RoundStage {
  private readonly sea: Sea;
  private readonly fish = new Map<string, Shown>();
  private anglers: Angler[] = [];
  private hooks: Hook[] = [];
  /** The hooks' points in stage units, as the server placed them. */
  private hookAt: Point[] = [];
  /** Each hook's room (`tagWideAt`) and its tag's move off the top bar (`tagShift`). */
  private tagWide: number[] = [];
  private tagMoves: TagMove[] = [];
  /** This question's tags did not fit the room above their hooks: they all move down by the same rule. */
  private tagsLevel = false;
  private hookAnswers: string[] = [];
  private hookFits: TagFit[] = [];
  private hookModes: HookMode[] = [];
  private choice: { n: number; hook: number | null; at: number } | null = null;
  /** The key's number each tag shows (1 to 4), null for none. */
  private hookKeys: (number | null)[] = [];
  private anglerKeys: string[] = [];
  private lurkers: Lurker[] = [];
  /** The scene's time the other fish began to pale this question, or null while they do not. */
  private paleAt: number | null = null;
  /** Ink left where a jellyfish let go, from the scene's time `at`. */
  private puffs: { view: Puff; at: number }[] = [];
  net: Net | null = null;
  /** The scene time the net was first drawn: it fades in from there. */
  private netBorn: number | null = null;
  /** The net's progress as last set, 0 to 1, for specs. */
  netProgress = 0;
  /** The top and the bottom of the water the net was cast over: a fish swims inside it. */
  private netArea = { top: 0, bottom: 0 };
  private mark: Mark | null = null;
  private players: readonly Player[] | null = null;
  private me: string | null = null;
  /** The question held: its `n` and `opensAt`. A question is new when either differs (the course's next game starts at 1 again). */
  private qn = -1;
  private qOpensAt = -1;
  private lastDeadline: number | null = null;
  private frozen: number | null = null;
  private reveal: RevealPlan | null = null;
  /** The sea of the last `joined` this stage drew. */
  private seaSeen: RoomState['sea'] = null;
  private floor: number | null = null;
  /** A fish was redrawn for a crowd this frame. */
  private redressed = false;
  private lastTime = 0;
  private destroyed = false;
  /** Whether drawings may move this frame: false under reduced motion. Fish still swim. */
  private motion = true;
  /** Whether tags show their key's number this frame: the device has a precise pointer. */
  private keys = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.sea = createSea(scene, C.sea);
    scene.add.existing(this.sea.object);
  }

  fishOf(id: string): Fish | undefined {
    return this.fish.get(id)?.view;
  }

  /** What the fish of `id` shows now, for specs. */
  shownOf(id: string): { at: Point | null; streak: number; rainbow: boolean; slimed: boolean; visible: boolean; named: boolean; alpha: number; scale: number } | null {
    const f = this.fish.get(id);
    return f ? { at: f.at, streak: f.streak, rainbow: f.rainbow, slimed: f.slimed, visible: f.view.object.visible, named: f.nameShown, alpha: f.alpha, scale: f.view.object.scaleX / C.fish.scale } : null;
  }

  /** The jellyfish's hold on the fish of `id` at a reveal: its spot, where it holds the fish, and who else is in it; null while it has none. */
  heldOf(id: string): { hook: number; at: Point; ids: readonly string[] } | null {
    const h = this.reveal?.held.get(id);
    return h?.by.tentacle ? { hook: h.by.hook, at: { x: h.x, y: h.y }, ids: h.by.ids } : null;
  }

  lurkerOf(i: number): Lurker | undefined {
    return this.lurkers[i];
  }

  /** How many clouds of ink show, for specs. */
  get inkClouds(): number {
    return this.puffs.length;
  }

  /** The points shown for a fish at the reveal, as "+850"; null when none. */
  gainOf(id: string): string | null {
    return this.fish.get(id)?.gain?.text.match(/\+\d+/)?.[0] ?? null;
  }

  /** Whether the fish of `id` and its name show. */
  shows(id: string): boolean {
    const f = this.fish.get(id);
    return !!f && f.view.object.visible && f.view.label.visible;
  }

  /** The mode last set on hook `i`, for specs. */
  modeOf(i: number): HookMode | undefined {
    return this.hookModes[i];
  }

  hookOf(i: number): Hook | undefined {
    return this.hooks[i];
  }

  anglerOf(i: number): Angler | undefined {
    return this.anglers[i];
  }

  /** Angler `i`'s pose as last set (`idle`, `asking`, `cast`, `net`), for specs. */
  poseOf(i: number): string {
    return this.anglerKeys[i]?.split(':')[0] ?? '';
  }

  get ringed(): Mark | null {
    return this.mark;
  }

  /** Each hook's point in stage units and its tag's box: what a tap is tested against. */
  hookTargets(): { at: Point; tag: TagBox | null }[] {
    return this.hooks.map((h, i) => ({ at: this.hookAt[i], tag: h.object.visible ? this.tagOf(i) : null }));
  }

  /** The stage y of the question box's top edge, or null with no box. */
  setFloor(y: number | null): void {
    this.floor = y;
  }

  /** Hook `i`'s tag where it shows: its hook's box moved by `tagShift`. */
  tagOf(i: number): TagBox | null {
    const h = this.hooks[i];
    const box = h?.tagBox ?? null;
    return box && movedBox(box, h.object.x, this.tagMoves[i]);
  }

  /**
   * A name a hook's tag would cover (a fish on its hook, seen by a watching host) goes just under the fish instead, where
   * no tag reaches. The fish puts its name back on top each time it is placed.
   */
  private nameClearOfTags(f: Shown): void {
    const name = f.view.label.getBounds();
    for (let i = 0; i < this.hooks.length; i++) {
      const t = this.hooks[i].object.visible ? this.tagOf(i) : null;
      if (t && name.right > t.left && name.left < t.right && name.bottom > t.top && name.top < t.bottom) {
        // the label's texts stand on its point: the point goes a name's height under the fish
        // from the fish's own drawn box, never `getBounds` on its baked Images (live texture state)
        f.view.label.setY(f.view.object.y + f.view.below() + name.height);
        return;
      }
    }
  }

  /** Puts hook `i`'s tag clear of the top bar and on the stage: call after each `setPosition` or new answer. */
  private moveTag(i: number): void {
    const h = this.hooks[i];
    const box = h.tagBox;
    const d = box ? tagShift(box, h.object.x, this.tagWide[i], this.tagsLevel) : NO_MOVE;
    this.tagMoves[i] = d;
    if (d.dx !== 0 || d.dy !== 0) h.tag.setPosition(h.object.x + d.dx, h.object.y - C.tag.lift + d.dy);
  }

  /**
   * Call every frame with the state, the server's time, the phase at that time, the scene's time and whether drawings
   * may move (false under reduced motion: the rainbow stands still, the jellyfish and the net fade in place,
   * nothing shakes; fish still swim) and whether tags show their key's number (`keys`).
   */
  frame(s: RoomState, now: number, phase: Phase | null, time: number, motion = true, keys = false): void {
    if (this.destroyed) return;
    this.motion = motion;
    this.keys = keys;
    if (s.status.kind !== 'in-room') this.choice = null; // a tap sent before the connection was lost is not known to have arrived
    const dt = Math.max(0, Math.min(100, time - this.lastTime));
    this.lastTime = time;
    this.sea.tick(time, motion);
    const sea = s.sea;
    if (sea === null) return;
    // Each `joined` brings a new sea: its snapshot may put a fish elsewhere (one that swam while the page was away), so
    // every fish swims there by the catch-up, never jumps.
    if (sea !== this.seaSeen) {
      if (this.seaSeen !== null) for (const f of this.fish.values()) f.catching = f.at !== null;
      this.seaSeen = sea;
    }
    const kx = STAGE.w / sea.width;
    const ky = STAGE.h / sea.height;
    const stage = (p: Point): Point => ({ x: p.x * kx, y: p.y * ky });
    if (this.hooks.length === 0) this.build(sea.hooks.map(stage));
    if (s.players !== this.players || s.me !== this.me) this.sync(s);

    const q = s.question;
    const fresh = q !== null && (q.n !== this.qn || q.opensAt !== this.qOpensAt);
    if (fresh) this.newQuestion(q);
    const reveal = phase === 'reveal' && q && s.reveal && s.reveal.n === q.n ? s.reveal : null;
    const open = q !== null && (phase === 'lead-in' || phase === 'question');
    const playing = open || reveal !== null;
    this.placeNet(s, q, phase, reveal, now);
    if (this.net) {
      this.netBorn ??= time;
      this.net.object.setAlpha(Math.min(1, (time - this.netBorn) / R.net.fadeMs));
    } else this.netBorn = null;
    if (!reveal || this.reveal?.n !== reveal.n) this.endReveal(phase === 'break', time);
    if (reveal && !this.reveal) this.startReveal(s, q!, reveal, now, time, stage, fresh);

    this.placeAnglers(q, phase, playing);
    this.placeHooks(s, q, phase, reveal, time, now);
    this.placeLurkers(s, q, phase, reveal, now, time);

    this.redressed = false;
    for (const p of s.players) {
      const f = this.fish.get(p.id);
      if (f) this.placeFish(f, p, s, q, phase, reveal, now, time, dt, stage);
    }
    this.placeCatches(s.me, time);
    this.placeMark(s, reveal);

    this.anglers.forEach((a, i) => {
      a.tick(time, motion);
      if (i === q?.asker && this.net) this.net.setAnchor(a.hand);
    });
    this.hooks.forEach((h, i) => {
      h.tick(time, motion);
      // A tag too tall for the stage stays scaled to fit, on top of the tick's own pulse.
      const k = this.tagMoves[i]?.k ?? 1;
      if (k !== 1) h.tag.setScale(h.tag.scaleX * k);
    });
    this.net?.tick(time, motion);
    this.mark?.tick(time, motion);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const f of this.fish.values()) this.drop(f);
    this.fish.clear();
    this.anglers.forEach(a => a.destroy());
    this.hooks.forEach(h => h.destroy());
    this.endReveal(false, this.lastTime);
    this.puffs.forEach(p => p.view.destroy());
    this.lurkers.forEach(l => l.destroy());
    this.net?.destroy();
    this.mark?.destroy();
    this.sea.destroy();
  }

  // ---- What is built once ----

  private build(points: Point[]): void {
    const anglers: Angler[] = [];
    const hooks: Hook[] = [];
    const wide: number[] = [];
    points.forEach((p, i) => {
      const a = createAngler(this.scene, i, { x: p.x - anglerOffset(i), y: C.sea.shoreY }, p);
      this.scene.add.existing(a.object);
      this.scene.add.existing(a.line);
      anglers.push(a);
      // A tag may widen to its room beside the others, and stays under Back and the badge where it would reach them.
      const room = hookRoom(p.x, points.map(o => o.x));
      const h = createHook(this.scene, p, undefined, room);
      wide.push(room.wide);
      h.object.setVisible(false);
      h.tag.setVisible(false);
      this.scene.add.existing(h.object);
      this.scene.add.existing(h.tag);
      hooks.push(h);
      const l = createLurker(this.scene, { x: p.x, y: C.lurker.y }, i);
      this.scene.add.existing(l.object);
      this.lurkers.push(l);
    });
    this.hookAt = points;
    this.anglers = anglers;
    this.anglerKeys = anglers.map(() => '');
    this.tagWide = wide;
    this.tagMoves = hooks.map(() => NO_MOVE);
    this.hookAnswers = hooks.map(() => '');
    this.hookModes = hooks.map((): HookMode => 'carrying');
    this.hooks = hooks;
  }

  /** A fish per roster player, with its look and name; a player gone from the roster loses theirs. */
  private sync(s: RoomState): void {
    const seen = new Set<string>();
    for (const p of s.players) {
      seen.add(p.id);
      let f = this.fish.get(p.id);
      if (f && f.look !== p.look) {
        this.drop(f);
        f = undefined;
      }
      if (!f) {
        const view = createFish(this.scene, p.look);
        this.scene.add.existing(view.object);
        this.scene.add.existing(view.label);
        f = {
          view, look: p.look, at: null, facing: 1, streak: -1, rainbow: false, slimed: false, nameShown: true,
          connected: true, alpha: -1, gain: null, placedBy: '', catching: false, lifted: false, bare: false,
        };
        this.fish.set(p.id, f);
      }
      f.view.setState({ name: p.name, edged: p.id === s.me });
      f.connected = p.connected;
    }
    for (const [id, f] of this.fish) {
      if (seen.has(id)) continue;
      this.drop(f);
      this.fish.delete(id);
    }
    this.players = s.players;
    this.me = s.me;
  }

  private drop(f: Shown): void {
    f.view.destroy();
    f.gain?.destroy();
    f.gain = null;
  }

  // ---- A question, its opening, its reveal ----

  /**
   * A new question: its answers go on the hooks now, while people read, so the tags are fitted before the cast, all
   * to one size. Each hook goes back to its place first: one reeled up in the last reveal is still high.
   */
  private newQuestion(q: QuestionMsg): void {
    this.lastDeadline = null;
    this.frozen = null;
    this.paleAt = null;
    this.net?.destroy();
    this.net = null;
    this.endReveal(false, this.lastTime);
    const answers = this.hooks.map((_, i) => (q.kind === 'choice' ? q.options?.[i] ?? '' : ''));
    const row = fitRow(answers, this.hookAt);
    this.tagsLevel = !row.fits;
    this.hooks.forEach((h, i) => {
      const answer = answers[i];
      const fit = row.tags[i];
      const held = this.hookFits[i];
      h.setPosition(this.hookAt[i].x, this.hookAt[i].y);
      if (answer !== this.hookAnswers[i] || held?.px !== fit.px || held.w !== fit.w || held.h !== fit.h) {
        h.setState({ answer, fit, mode: 'carrying' });
        this.hookAnswers[i] = answer;
        this.hookFits[i] = fit;
        this.hookModes[i] = 'carrying';
      } else if (this.hookModes[i] !== 'carrying') {
        h.setState({ mode: 'carrying' });
        this.hookModes[i] = 'carrying';
      }
      this.moveTag(i);
      this.anglers[i]?.setHook(this.hookAt[i]);
    });
    for (const f of this.fish.values()) {
      f.gain?.destroy();
      f.gain = null;
    }
    this.qn = q.n;
    this.qOpensAt = q.opensAt;
  }

  /**
   * `landed`: the question came in this frame, already in its reveal; nothing drawn before it counts, as on a fresh page.
   * A fish with no drawn place is where its swim puts it at the server's time `now`: where it stands, never where that
   * swim began (a swim outlives questions).
   */
  private startReveal(s: RoomState, q: QuestionMsg, reveal: RevealMsg, now: number, time: number, stage: (p: Point) => Point, landed: boolean): void {
    const from = new Map<string, Point>();
    const before = new Map<string, number>();
    for (const p of s.players) {
      const f = landed ? undefined : this.fish.get(p.id);
      from.set(p.id, f?.at ?? stage(this.swimPoint(s, p, now)));
      before.set(p.id, f && f.streak >= 0 ? f.streak : p.streak);
    }
    const plan: RevealPlan = { n: reveal.n, at: time, from, before, reeled: new Set(), packed: new Map(), catches: [], held: new Map(), gains: new Map() };
    if (q.kind === 'choice') {
      for (const row of reveal.players) {
        const hook = this.bitHook(q, row);
        if (hook !== null && row.outcome === 'wrong') plan.reeled.add(hook);
      }
      this.planCatches(plan, s, q, reveal);
      const right = typeof reveal.right === 'number' && spotUsed(q, reveal.right) ? this.hookAt[reveal.right] : undefined;
      if (right) {
        const left = right.x > STAGE.w * R.reveal.gains.flipX;
        this.gainColumn(plan, s, reveal, right.x + (left ? -1 : 1) * R.reveal.gains.dx, right.y + R.reveal.gains.top, left);
      }
    } else if (reveal.net === 'pulled' && this.net) {
      this.net.setOutcome('pulled');
      const ids = s.players.map(p => p.id);
      const spots = this.sackSpots(s.players.map(p => ({ size: sizeOf(p.streak), mine: p.id === s.me })), this.net);
      ids.forEach((id, i) => plan.packed.set(id, spots[i]));
    } else if (reveal.net === 'torn' && this.net) {
      this.net.setOutcome('torn');
      // The freed fish go to where they swam, too close for points beside each: a column at the right edge.
      this.gainColumn(plan, s, reveal, STAGE.w - R.reveal.gains.edge, R.reveal.gains.tornTop, true);
    }
    this.reveal = plan;
  }

  /** The hook a reveal's row says its fish bit, when the question uses that spot; else null. */
  private bitHook(q: QuestionMsg, row: RevealRow | null): number | null {
    const hook = row?.hook;
    return typeof hook === 'number' && this.hookAt[hook] !== undefined && spotUsed(q, hook) ? hook : null;
  }

  /**
   * Who takes whom. Each player with no answer goes to the nearest jellyfish under an answer in use, by x, as long as
   * it has room: three, or an equal share of a bigger number. A jellyfish has three tentacles at most, so more than
   * three players are split among them from left to right, bunched up and drawn smaller, the reader's own fish in the middle.
   */
  private planCatches(plan: RevealPlan, s: RoomState, q: QuestionMsg, reveal: RevealMsg): void {
    const none = reveal.players.filter(r => r.outcome === 'none' && this.bitHook(q, r) === null).map(r => r.id).filter(id => plan.from.has(id));
    const spots = this.hookAt.map((_, i) => i).filter(i => spotUsed(q, i));
    if (none.length === 0 || spots.length === 0) return;
    const x = (id: string): number => plan.from.get(id)!.x;
    const room = Math.max(C.lurker.holds.length, Math.ceil(none.length / spots.length));
    const taken = new Map<number, string[]>(spots.map(i => [i, []]));
    const near = none.flatMap(id => spots.map(i => ({ id, i, d: Math.abs(x(id) - this.hookAt[i].x) })))
      .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id) || a.i - b.i);
    const done = new Set<string>();
    for (const { id, i } of near) {
      const list = taken.get(i)!;
      if (done.has(id) || list.length >= room) continue;
      list.push(id);
      done.add(id);
    }
    for (const [hook, ids] of taken) {
      ids.sort((a, b) => x(a) - x(b) || a.localeCompare(b));
      const n = Math.min(ids.length, C.lurker.holds.length);
      const holds = n === 1 ? [x(ids[0]) < this.hookAt[hook].x ? 0 : 2] : n === 2 ? [0, 2] : [0, 1, 2];
      for (let k = 0; k < n; k++) {
        const group = ids.slice(Math.round((k * ids.length) / n), Math.round(((k + 1) * ids.length) / n));
        const own = group.indexOf(s.me ?? '');
        if (own > 0) group.unshift(...group.splice(own, 1));
        const scale = group.length === 1 ? 1 : Math.max(0.45, 1 - 0.12 * group.length);
        const streak = (id: string): number => plan.before.get(id) ?? 0;
        const reach = 44 * scale * Math.sqrt(group.length - 1);
        const by: Catch = { hook, ids: group, size: group.length === 1 ? sizeOf(streak(group[0])) : Math.max(1, (reach + 26 * scale) / 40), tentacle: null };
        plan.catches.push(by);
        const hold = C.lurker.holds[holds[k]];
        group.forEach((id, i) => {
          const r = 44 * scale * Math.sqrt(i);
          plan.held.set(id, { by, x: this.hookAt[hook].x + hold.x + r * Math.cos(i * 2.4), y: C.lurker.y + hold.y + r * 0.8 * Math.sin(i * 2.4), scale });
        });
      }
    }
  }

  /** Ends the reveal shown: every tentacle goes, and with `ink` leaves a cloud of it where it held its catch. */
  private endReveal(ink: boolean, time: number): void {
    for (const c of this.reveal?.catches ?? []) {
      const at = this.middleOf(c);
      if (c.tentacle && ink && at) {
        const view = createPuff(this.scene, at, c.size);
        view.object.setDepth(c.tentacle.object.depth);
        this.scene.add.existing(view.object);
        this.puffs.push({ view, at: time });
      }
      c.tentacle?.destroy();
    }
    this.reveal = null;
  }

  /** The middle of the drawn bodies a tentacle takes, where they show now. */
  private middleOf(c: Catch): Point | null {
    const at = c.ids.map(id => this.fish.get(id)).filter((f): f is Shown => !!f && f.at !== null);
    if (at.length === 0) return null;
    const sum = at.reduce((m, f) => ({ x: m.x + f.view.object.x, y: m.y + f.view.object.y + C.fish.lift * f.view.object.scaleY }), { x: 0, y: 0 });
    return { x: sum.x / at.length, y: sum.y / at.length };
  }

  /** The tentacles and the ink, once the fish are where they show this frame. */
  private placeCatches(me: string | null, time: number): void {
    const since = this.reveal ? time - this.reveal.at - R.reveal.outcomeMs : -1;
    for (const c of since >= 0 ? this.reveal!.catches : []) {
      const at = this.middleOf(c);
      if (!at) {
        c.tentacle?.object.setVisible(false);
        continue;
      }
      if (!c.tentacle) {
        c.tentacle = createTentacle(this.scene);
        c.tentacle.object.setDepth(me !== null && c.ids.includes(me) ? LAYER.ownGrip : LAYER.grip);
        this.scene.add.existing(c.tentacle.object);
      }
      const reach = Math.min(1, since / R.reveal.reachMs);
      c.tentacle.tick(time, this.motion);
      c.tentacle.place(this.lurkers[c.hook].root, at, this.motion ? reach : 1, c.size);
      c.tentacle.object.setAlpha(this.motion ? 1 : reach);
    }
    this.puffs = this.puffs.filter(p => {
      const k = (time - p.at) / R.puffMs;
      p.view.play(k, this.motion);
      if (k >= 1) p.view.destroy();
      return k < 1;
    });
  }

  /**
   * The sack's places: `packFish` at the sack's own scale, or, when the class is small enough, every fish drawn up
   * to twice as big so a sack of a dozen does not look empty. The largest factor whose places keep every pair of
   * fish apart wins; the same factor for all, so the prize stays the biggest.
   */
  private sackSpots(items: { size: number; mine: boolean }[], net: Net): { x: number; y: number; scale: number }[] {
    const biggest = Math.max(1, ...items.map(it => it.size));
    for (const k of SACK_GROW) {
      if (k * biggest > SACK_MAX) continue;
      const spots = packFish(items.map(it => ({ size: it.size * k, mine: it.mine })), net.pack);
      const r = (i: number): number => HALF_FISH * items[i].size * k * PACK_SCALE;
      let apart = true;
      for (let i = 0; i < spots.length && apart; i++) {
        for (let j = i + 1; j < spots.length && apart; j++) {
          if (Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y) < 0.6 * (r(i) + r(j))) apart = false;
        }
      }
      if (apart) return spots.map(p => ({ ...p, scale: p.scale * k }));
    }
    return packFish(items, net.pack);
  }

  // ---- Each drawing, every frame ----

  private placeAnglers(q: QuestionMsg | null, phase: Phase | null, playing: boolean): void {
    const asker = q?.asker ?? -1;
    this.anglers.forEach((a, i) => {
      let pose: AnglerPose = 'idle';
      let look: -1 | 0 | 1 = 0;
      const toward = (): -1 | 0 | 1 => (asker < 0 || asker === i ? 0 : this.hookAt[asker].x < this.hookAt[i].x ? -1 : 1);
      if (q && playing) {
        if (phase === 'lead-in') {
          pose = i === asker ? 'asking' : 'idle';
          look = toward();
        } else if (q.kind === 'choice') {
          // a resting angler, at a spot the question does not use, keeps its line out of the water
          pose = spotUsed(q, i) ? 'cast' : 'idle';
        } else {
          pose = i === asker ? 'net' : 'idle';
          look = toward();
        }
      }
      const key = `${pose}:${look}`;
      if (key !== this.anglerKeys[i]) {
        a.setState({ pose, look });
        this.anglerKeys[i] = key;
      }
    });
  }

  private placeHooks(s: RoomState, q: QuestionMsg | null, phase: Phase | null, reveal: RevealMsg | null, time: number, now: number): void {
    const out = q?.kind === 'choice' && (phase === 'question' || reveal !== null);
    const aimed = reveal ? null : this.aimedHook(s, q, phase, now);
    this.hooks.forEach((h, i) => {
      const shown = out && spotUsed(q, i);
      if (h.object.visible !== shown) {
        h.object.setVisible(shown);
        h.tag.setVisible(shown);
      }
      if (!shown) return;
      let mode: HookMode = !s.watching && s.lockedHook === i ? 'locked' : aimed === i ? 'aimed' : 'carrying';
      let at = this.hookAt[i];
      if (reveal) {
        mode = reveal.right === i ? 'right' : 'dimmed';
        if (this.reveal?.reeled.has(i)) at = { x: at.x, y: at.y - this.reel(time) * (at.y - R.reveal.reelY) };
      }
      if (mode !== this.hookModes[i]) {
        h.setState({ mode });
        this.hookModes[i] = mode;
      }
      // the number of the key that would choose this hook now: the n-th used spot, shown in an open hook question to a reader with a fine pointer who is neither a watching host nor a non-member
      const live = this.keys && !reveal && phase === 'question' && !s.watching && q?.member !== false;
      const key = live ? usedHooks(q!.options!.filter(o => typeof o === 'string').length).indexOf(i) + 1 || null : null;
      if (key !== (this.hookKeys[i] ?? null)) {
        h.setState({ key });
        this.hookKeys[i] = key;
      }
      h.setPosition(at.x, at.y);
      this.moveTag(i);
      // A reeled hook's tag would rise off the stage with it: it fades out as the reel starts.
      const fade = reveal && this.reveal?.reeled.has(i) ? Math.max(0, 1 - 3 * this.reel(time)) : 1;
      h.tag.setVisible(fade > 0);
      if (fade < 1) h.tag.setAlpha(fade);
      this.anglers[i]?.setHook(at);
    });
  }

  /**
   * The hook marked `aimed`, or null. The reader's last tap the engine sent decides for `C.round.aimWaitMs`: a hook tap marks
   * that hook, a water tap marks none. Outside that wait, with no tap, or once the connection was lost since the tap, the
   * reader's own swim of this question alone decides. Never after the bite (`lockedHook` takes over), once the clock
   * closes, at the reveal, for a watching host or a non-member.
   */
  private aimedHook(s: RoomState, q: QuestionMsg | null, phase: Phase | null, now: number): number | null {
    if (!q || q.kind !== 'choice' || phase !== 'question' || s.watching || s.me === null || s.notMember === q.n || s.answered) return null;
    if (now >= q.opensAt + q.clockMs) return null;
    const c = this.choice;
    if (c && c.n === q.n && now - c.at < C.round.aimWaitMs) return c.hook !== null && spotUsed(q, c.hook) ? c.hook : null;
    const swim = s.swims[s.me];
    if (!swim || !s.sea || swim.at < q.opensAt) return null;
    const i = s.sea.hooks.findIndex(h => Math.hypot(h.x - swim.to.x, h.y - swim.to.y) <= 1);
    return i >= 0 && spotUsed(q, i) ? i : null;
  }

  /** The round tells the stage each tap the engine sent: question `n`, the hook chosen (null for open water), at server time `now`. */
  chose(n: number, hook: number | null, now: number): void {
    this.choice = { n, hook, at: now };
  }

  /** The right fish's points as a column of "+850  Name" from (x, top), most first; as many rows as fit, my own always. */
  private gainColumn(plan: RevealPlan, s: RoomState, reveal: RevealMsg, x: number, top: number, left: boolean): void {
    const G = R.reveal.gains;
    const rows = reveal.players.filter(r => r.outcome === 'right' && r.gained > 0).sort((a, b) => b.gained - a.gained || a.id.localeCompare(b.id));
    const shown = rows.length <= G.max ? rows : [...rows.slice(0, G.max - 1), rows.slice(G.max - 1).find(r => r.id === s.me) ?? rows[G.max - 1]];
    shown.forEach((r, i) => plan.gains.set(r.id, { x, y: top + i * G.rowH, left }));
  }

  /** How far a wrong hook has been reeled up: 0 to 1, eased. */
  private reel(time: number): number {
    if (!this.reveal) return 0;
    const t = Math.max(0, Math.min(1, (time - this.reveal.at - R.reveal.outcomeMs) / R.reveal.reelMs));
    return 1 - (1 - t) * (1 - t);
  }

  /**
   * A jellyfish waits under each answer in use while a hook question's clock runs, angrier as it does. At the reveal the
   * ones with nobody to take sink away; the others hold their catch until the reveal ends.
   */
  private placeLurkers(s: RoomState, q: QuestionMsg | null, phase: Phase | null, reveal: RevealMsg | null, now: number, time: number): void {
    const open = q?.kind === 'choice' && phase === 'question';
    const over = reveal !== null && this.reveal !== null && time - this.reveal.at >= R.reveal.outcomeMs;
    this.lurkers.forEach((l, i) => {
      const used = q?.kind === 'choice' && spotUsed(q, i) && (open || reveal !== null);
      l.setWaiting(used && (!over || this.reveal!.catches.some(c => c.hook === i)));
      if (used) l.setRage(reveal ? 1 : (now - q.opensAt) / Math.max(1, q.clockMs));
      l.tick(time, this.motion);
    });
    if (open && !s.watching) this.paleAt ??= time;
    else this.paleAt = null;
  }

  /**
   * The net of a net round: cast when its clock starts, climbing so its bottom reaches the surface as the server's
   * deadline arrives. A later deadline lets it slip, an earlier one makes it jump; once more than half are right it
   * stops where it is and loosens.
   */
  private placeNet(s: RoomState, q: QuestionMsg | null, phase: Phase | null, reveal: RevealMsg | null, now: number): void {
    const wanted = q?.kind === 'fill' && (phase === 'question' || reveal !== null);
    if (!wanted) {
      if (this.net) {
        this.net.destroy();
        this.net = null;
      }
      return;
    }
    if (!this.net) {
      const slots = s.players.map(p => slotPoint(p.slot).y * (STAGE.h / (s.sea?.height ?? STAGE.h)));
      const top = (slots.length ? Math.min(...slots) : STAGE.h / 2) - R.net.above;
      this.net = createNet(this.scene, { left: R.net.side, right: STAGE.w - R.net.side, top, bottom: R.net.bottom }, C.sea.waterline);
      this.netArea = { top, bottom: R.net.bottom };
      this.scene.add.existing(this.net.object);
      const hand = this.anglers[q!.asker]?.hand;
      if (hand) this.net.setAnchor(hand);
    }
    if (reveal || !q) return;
    const start = q.opensAt;
    const deadline = s.clock?.deadline ?? q.opensAt + q.clockMs;
    if (this.lastDeadline !== null && deadline !== this.lastDeadline) {
      if (deadline > this.lastDeadline) this.net.slip(); else this.net.jump();
    }
    this.lastDeadline = deadline;
    let progress = Math.max(0, Math.min(1, (now - start) / Math.max(1, deadline - start)));
    if (s.clock?.safe) {
      this.frozen ??= progress;
      progress = this.frozen;
    }
    this.net.setSafe(!!s.clock?.safe);
    this.net.setProgress(progress);
    this.netProgress = progress;
  }

  private placeMark(s: RoomState, reveal: RevealMsg | null): void {
    const mine = s.me !== null ? this.fish.get(s.me) : undefined;
    const spot = s.me !== null ? this.reveal?.packed.get(s.me) : undefined;
    if (!reveal || reveal.net !== 'pulled' || !mine || !spot || !this.net) {
      this.mark?.destroy();
      this.mark = null;
      return;
    }
    if (!this.mark) {
      this.mark = createMark(this.scene);
      this.scene.add.existing(this.mark.object);
    }
    const at = this.net.carry(spot);
    this.mark.place(at.x, at.y, sizeOf(mine.streak), spot.scale);
  }

  /**
   * Whether the player's latest swim is an answer to the open question: it goes to a hook the question uses and was made in
   * it (`at` not before `opensAt`). A bite's `at` is the server's time of the tap, inside the clock, which starts at `opensAt`;
   * a swim said again keeps its old `at`, so one kept from an earlier question is no answer.
   */
  private onAHook(s: RoomState, p: Player): boolean {
    const swim = s.swims[p.id];
    const q = s.question;
    return !!swim && !!q && !!s.sea && swim.at >= q.opensAt
      && s.sea.hooks.some((h, i) => spotUsed(q, i) && Math.hypot(h.x - swim.to.x, h.y - swim.to.y) <= 1);
  }

  /** Where the server's latest swim puts the fish at `now`, or its slot, in the sea's units. */
  private swimPoint(s: RoomState, p: Player, now: number): Point {
    const swim = s.swims[p.id];
    return swim && s.sea ? positionAt(swim, now, s.sea.speed) : slotPoint(p.slot);
  }

  private placeFish(
    f: Shown, p: Player, s: RoomState, q: QuestionMsg | null, phase: Phase | null, reveal: RevealMsg | null,
    now: number, time: number, dt: number, stage: (p: Point) => Point,
  ): void {
    const mine = p.id === s.me;
    const open = q !== null && (phase === 'lead-in' || phase === 'question');
    const brk = phase === 'break' ? s.break : null;
    let target = stage(this.swimPoint(s, p, now));
    /** On the server's swim, not a place of the scene's: it faces the way it swims. */
    let onSwim = true;
    let exact = true;
    let streak = p.streak;
    let rainbow = false;
    let slimed = false;
    let nameShown = true;
    const own = mine ? C.fish.own : 1;
    let scale = own;
    let bare = false;
    let rotation = 0;
    let depth = (mine ? LAYER.own : LAYER.fish) + depthOf(streak);
    let held = false;
    let pale = 0;
    let gain: number | null = null;
    let waiting = false;

    if (open && q) {
      rainbow = q.rainbow === p.id;
      slimed = q.slimed.includes(p.id);
      if (q.kind === 'fill' && this.net) {
        // It swims inside the net, which carries it up as it climbs.
        const N = this.netArea;
        target = { x: target.x, y: Math.max(N.top + R.netInside, Math.min(N.bottom - R.netInside, target.y)) - this.net.lift };
        exact = false;
      } else if (q.kind === 'choice' && !mine && this.paleAt !== null) {
        // A pale print where its swim before the clock put it: the room keeps no swim of another player's until the reveal.
        pale = Math.min(1, (time - this.paleAt) / C.lurker.paleMs);
        nameShown = pale < 1;
      } else if (q.kind === 'choice' && phase === 'question' && s.watching) {
        // What a teacher projects: every fish, the ones still choosing faint, the ones on a hook full.
        waiting = !this.onAHook(s, p);
      }
    } else if (brk) {
      rainbow = brk.rainbow === p.id;
      slimed = brk.slimed.includes(p.id);
    } else if (reveal && q && this.reveal) {
      onSwim = false;
      const plan = this.reveal;
      const row = reveal.players.find(r => r.id === p.id) ?? null;
      const since = time - plan.at;
      const out = since >= R.reveal.outcomeMs;
      if (!out) streak = plan.before.get(p.id) ?? streak;
      rainbow = out ? reveal.fastest === p.id : q.rainbow === p.id;
      slimed = q.slimed.includes(p.id);
      exact = false;
      target = plan.from.get(p.id) ?? target;
      if (q.kind === 'choice') {
        const hook = this.bitHook(q, row);
        if (hook !== null) {
          // It swims from its hook to the place the server gave it under the hook (its swim, eased toward).
          target = stage(this.swimPoint(s, p, now));
          // Names would pile up where fish share a hook: only my own and the fastest's show, unless the fish is alone there.
          const there = reveal.players.filter(r => r.hook === hook).length;
          nameShown = mine || reveal.fastest === p.id || there === 1;
          bare = !mine && there > C.fish.crowd;
        }
        if (row?.outcome === 'wrong' && row.hook != null && plan.reeled.has(row.hook)) {
          const hook = this.hookAt[row.hook];
          target = { x: target.x, y: target.y - this.reel(time) * (hook.y - R.reveal.reelY) };
        }
        const hold = plan.held.get(p.id);
        if (hold && out) {
          // The tentacle reaches it where it is, then drags it, struggling, to the jellyfish's side.
          held = true;
          const t = Math.max(0, Math.min(1, (since - R.reveal.outcomeMs - R.reveal.reachMs) / R.reveal.dragMs));
          const k = t * t * (3 - 2 * t);
          target = { x: target.x + (hold.x - target.x) * k, y: target.y + (hold.y - target.y) * k };
          scale = own + (hold.scale - own) * k;
          nameShown = mine || hold.by.ids.length === 1;
          if (this.motion) rotation = Math.sin(posed(time) / 44 + p.slot) * (t < 1 ? 0.14 : 0.05);
        }
      } else {
        // a torn net lines nobody up: each freed fish goes to its swim (its slot if it never swam)
        target = stage(this.swimPoint(s, p, now));
        const spot = plan.packed.get(p.id);
        if (reveal.net === 'pulled' && spot && this.net) {
          target = this.net.carry(spot);
          scale = spot.scale;
          rotation = this.net.swing;
          nameShown = mine;
        }
      }
      if (out && row?.outcome === 'right' && row.gained > 0 && (reveal.net !== 'pulled' || mine)) gain = row.gained;
    }

    depth = (mine ? LAYER.own : pale > 0 ? LAYER.pale : LAYER.fish) + depthOf(streak);

    // Where it shows: the server's swim exactly, a place of the scene's eased toward (no faster than the catch-up); the drawn body on the stage. After
    // a change of phase or of a jellyfish's hold, an exact place is swum to fast, never jumped to (a reveal's end),
    // and kept to exactly once reached.
    const half = HALF_FISH * sizeOf(streak) * scale;
    target = { x: Math.max(half, Math.min(STAGE.w - half, target.x)), y: target.y };
    // the reader's own fish never rests on the question's words: it waits on the box's top edge
    const top = mine && !held && q?.kind === 'choice' && this.floor !== null ? this.floor - f.view.below() - 4 : Infinity;
    const lifted = target.y > top;
    if (lifted) target.y = top;
    const placedBy = `${phase}:${held}`;
    if (lifted && !f.lifted) f.catching = f.at !== null;
    f.lifted = lifted;
    if (placedBy !== f.placedBy) {
      f.placedBy = placedBy;
      f.catching = f.at !== null;
    }
    if (f.at === null || (exact && !f.catching)) {
      f.at = target;
    } else if (exact) {
      const dx = target.x - f.at.x;
      const dy = target.y - f.at.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = R.catchUp.perMs * dt;
      f.catching = d > Math.max(step, R.catchUp.near);
      f.at = f.catching ? { x: f.at.x + (dx * step) / d, y: f.at.y + (dy * step) / d } : target;
    } else {
      // eased, never faster than the catch-up: a reveal landed in by a `joined` may start far from where it was drawn
      const k = 1 - Math.exp(-dt / R.easeMs);
      const mx = (target.x - f.at.x) * k;
      const my = (target.y - f.at.y) * k;
      const m = Math.sqrt(mx * mx + my * my);
      const c = Math.min(1, (R.catchUp.perMs * dt) / (m || 1));
      f.at = { x: f.at.x + mx * c, y: f.at.y + my * c };
    }
    const swim = s.swims[p.id];
    let facing = f.facing;
    if (onSwim && swim && swim.to.x !== swim.from.x) facing = swim.to.x < swim.from.x ? -1 : 1;

    if (streak !== f.streak || rainbow !== f.rainbow || slimed !== f.slimed || facing !== f.facing) {
      f.view.setState({ streak, rainbow, slimed, facing });
      f.streak = streak;
      f.rainbow = rainbow;
      f.slimed = slimed;
      f.facing = facing;
    }
    if (bare !== f.bare && !this.redressed) {
      this.redressed = true; // one fish a frame: each may bake a drawing
      f.bare = bare;
      f.view.setState({ bare });
    }
    f.view.setScale(scale);
    f.view.object.setRotation(rotation);
    f.view.setPosition(f.at.x, f.at.y);
    f.view.object.setDepth(depth);
    // In a net round the names go over the mesh so each stays readable.
    f.view.label.setDepth(mine ? LAYER.ownLabel : q?.kind === 'fill' ? NET_LABEL_DEPTH : LABEL_DEPTH);
    if (nameShown !== f.nameShown) {
      f.nameShown = nameShown;
      f.view.label.setVisible(nameShown);
    }
    const alpha = (f.connected ? 1 : C.lobby.awayAlpha) * (waiting ? WAITING_ALPHA : 1) * (1 - (1 - C.lurker.pale) * pale);
    if (alpha !== f.alpha) {
      f.alpha = alpha;
      f.view.object.setAlpha(alpha);
      f.view.label.setAlpha(alpha);
    }
    f.view.tick(time, this.motion);
    if (f.nameShown) this.nameClearOfTags(f);

    const column = this.reveal?.gains.get(p.id);
    if (gain !== null && reveal?.net !== 'pulled' && !column) gain = null;
    if (gain !== null) {
      if (!f.gain) {
        const text = column ? (column.left ? `${p.name}  +${gain}` : `+${gain}  ${p.name}`) : `+${gain}`;
        f.gain = label(this.scene, 0, 0, text, { size: mine ? R.reveal.gainPx : R.reveal.gains.px, color: mine ? R.gold : '#ffffff', typed: column !== undefined })
          .setOrigin(column?.left ? 1 : 0, 0.5).setStroke(C.fish.nameInk, 6).setDepth(LAYER.tag + 1);
      }
      if (column) {
        f.gain.setPosition(column.x, column.y);
      } else {
        // In the sack: beside my own fish, rising a little.
        const rise = this.motion ? Math.min(1, (time - (this.reveal?.at ?? time) - R.reveal.outcomeMs) / 1500) * R.reveal.gainRise : 0;
        f.gain.setPosition(f.at.x + 50 * sizeOf(streak) * scale, f.at.y - 10 - rise);
      }
    } else if (f.gain && !reveal) {
      f.gain.destroy();
      f.gain = null;
    }
  }
}
