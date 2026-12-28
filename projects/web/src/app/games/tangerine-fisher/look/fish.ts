import Phaser from 'phaser';
import { C } from '../constants';
import { FISH, FishLook, lookOf } from './fish-catalogue';
import { drawBody, drawTail, EDGE, FishStyle, hueCss, jointOf, lengthOf, PHASES, PLAIN, reachOf } from './fish-draw';
import { Level } from './fish-dress';
import { Art, canBake, characters, safeText } from './bake';
import { Box, offset, union } from './ink';
import { LAYER } from './layers';
import { Strip } from './strip';
import { Column, columnAt, FACING, Turn } from './swim-wave';
import { accentRoom, stageScale } from './ui';

/**
 * The only thing a scene may import from the fish drawings. A scene asks for a fish, tells it
 * its state and moves it; it never draws. An image file can replace these drawings later
 * without a scene changing, as long as it keeps this interface.
 */

const F = C.fish;

export interface FishState {
  /** Shown above the fish. Typed by a person: may hold Vietnamese letters. */
  name: string;
  /** The right answers in a row. Sets which of the three drawings and the title. */
  streak: number;
  /** The moving rainbow on the tail and the name. */
  rainbow: boolean;
  /** Covered in a jellyfish's black ink. */
  slimed: boolean;
  /** 1 faces right, -1 faces left. */
  facing: 1 | -1;
  /** The player's own: a yellow edge round it. */
  edged: boolean;
  /** Without its scale lines: one of a crowd. */
  bare: boolean;
}

export interface Fish {
  /**
   * The fish without its name. Add it directly to a scene's display list (a Container ignores its
   * children's depth) and give it `depthOf(streak)`. Its origin is the fish's position.
   */
  readonly object: Phaser.GameObjects.Container;
  /**
   * The name with its title, a separate object so a name is drawn above every fish: add it
   * directly to the scene too. It sits at `LABEL_DEPTH`; a scene may raise it. `setPosition`,
   * `setScale`, `setState`, `tick` and `destroy` keep it in step.
   */
  readonly label: Phaser.GameObjects.Container;
  /** Changes what is given; redraws only what that changes. Does nothing after `destroy`. */
  setState(state: Partial<FishState>): void;
  setPosition(x: number, y: number): void;
  /** Scales the fish, on top of `C.fish.scale`; the label keeps its size and follows the fish's top. */
  setScale(scale: number): void;
  /** Call every frame with the scene's time. With `motion` off the fish stands still. */
  tick(timeMs: number, motion: boolean): void;
  /**
   * How far below its position the fish reaches at its scale, over the whole bob, in stage units: from the boxes its
   * drawings gave, never from a texture.
   */
  below(): number;
  destroy(): void;
}

/** The ids of the eight fish, in the order the picker shows them. */
export const FISH_IDS: readonly string[] = FISH.map(f => f.id);

/** The name to show for a fish id. */
export function fishName(id: string): string {
  return lookOf(id).name;
}

/** 0 to `C.fish.maxFatness`: the streak, capped. */
export function fatnessOf(streak: number): number {
  return Math.max(0, Math.min(F.maxFatness, Math.floor(streak) || 0));
}

/**
 * The depth a scene gives a fish of this streak: higher for a smaller fish, so a smaller fish is
 * always drawn above a bigger one it overlaps. A scene sets it with `fish.object.setDepth`.
 */
export function depthOf(streak: number): number {
  return F.maxFatness - fatnessOf(streak);
}

/** The depth of every fish's label: above every fish depth `depthOf` can give. */
export const LABEL_DEPTH = LAYER.label;

/** Which of its three drawings a fish of this streak wears: it changes with the titles. */
export function levelOf(streak: number): Level {
  return Math.min(2, F.titles.filter(t => streak >= t.from).length) as Level;
}

/**
 * How many times the plain fish a fish of this streak is drawn, in length and height. A holder such as a jellyfish's tentacle
 * sizes itself by it. The plain fish itself is drawn at `C.fish.scale`.
 */
export function sizeOf(streak: number): number {
  return F.sizes[levelOf(streak)];
}

/** The title a streak has earned, or null. */
export function titleOf(streak: number): string | null {
  return [...F.titles].reverse().find(t => streak >= t.from)?.text ?? null;
}

/** A fish of look `lookId`; an unknown id gives the tangerine. */
export function createFish(scene: Phaser.Scene, lookId: string): Fish {
  return new FishView(scene, lookOf(lookId));
}

/** A still fish with no name, fitted to a `size` square and centred on the origin: for pickers. */
export function fishPortrait(scene: Phaser.Scene, lookId: string, size: number, streak = 0): Phaser.GameObjects.Container {
  const look = lookOf(lookId);
  const level = levelOf(streak);
  const tail = new Art(scene);
  const body = new Art(scene);
  const J = jointOf(look, level);
  const b = body.show(keyOf('fish', look, level, PLAIN), g => drawBody(g, look, level, PLAIN));
  const box = union(b, offset(tail.show(keyOf('fish-tail', look, level, PLAIN), g => drawTail(g, look, level, PLAIN)), J.x, J.y));
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  tail.node.setPosition(J.x - cx, J.y - cy);
  body.node.setPosition(-cx, -cy);
  return scene.make.container({}, false).add([tail.node, body.node]).setScale(size / Math.max(box.right - box.left, box.bottom - box.top));
}

function keyOf(part: 'fish' | 'fish-tail', look: FishLook, level: Level, { step, inked, edge, bare }: FishStyle): string {
  return `${part}:${look.id}:${level}${step === null ? '' : `:turn${step}`}${inked ? ':inked' : ''}${edge ? ':edge' : ''}${bare ? ':bare' : ''}`;
}

/** How far the body bobs, up and down. */
const BOB = 2.5;
/** A turn's poses: how wide the front and the rear are drawn, below 0 still facing the old way. The head goes first. */
export const TURN: readonly (readonly [front: number, rear: number])[] = [[-0.5, -0.9], [0.4, -0.5], [0.8, 0.4], [0.95, 0.8]];
const KEYS = [[-1, -1], ...TURN, [1, 1]];

/** The turn `poses` of its poses in, smooth between them, begun at `from`: a fish sent back in mid-turn goes on from where it is. Null once it is over. */
export function turnAfter(poses: number, from: Turn = { front: -1, rear: -1 }): Turn | null {
  const i = Math.floor(Math.max(0, poses));
  if (i >= KEYS.length - 1) return null;
  const t = Math.max(0, poses) - i;
  const between = (end: 0 | 1): number => KEYS[i][end] + (KEYS[i + 1][end] - KEYS[i][end]) * t;
  const begun = (start: number, width: number): number => 1 - ((1 - width) * (1 - start)) / 2;
  return { front: begun(from.front, between(0)), rear: begun(from.rear, between(1)) };
}

/** A tail and a body, each with its yellow edge under it, all on meshes that one wave bends. */
class FishView implements Fish {
  readonly object: Phaser.GameObjects.Container;
  readonly label: Phaser.GameObjects.Container;
  private readonly flipper: Phaser.GameObjects.Container;
  private readonly tail: Art;
  private readonly body: Art;
  /** The yellow edge. */
  private readonly edges: [tail: Art, body: Art];
  private nameText: Phaser.GameObjects.Text | null = null;
  /** A rainbow name has one Text per turn, each painted once, made when its turn first comes. */
  private phaseTexts: (Phaser.GameObjects.Text | undefined)[] = [];
  private destroyed = false;

  private state: FishState = { name: '', streak: 0, rainbow: false, slimed: false, facing: 1, edged: false, bare: false };
  private level: Level = 0;
  /** What is drawn now. */
  private bodyDrawn = '';
  private tailDrawn = '';
  private labelDrawn = '';
  /** The rainbow's turn: how many `rainbowMs` of time have passed, 0 when still. */
  private step = 0;
  /** Keeps neighbours from swimming in step. */
  private phase = 0;
  /** When the turn under way began, or null. */
  private turnAt: number | null = null;
  private now: number | null = null;
  private turn: Turn = FACING;
  private turnFrom: Turn = FACING;
  /** Where the wave is, and how strong: `C.fish.swim.rest` in still water, 1 in a fast swim, 0 with motion off. */
  private beat = 0;
  private effort = 0;
  /** Where the fish was at its last frame. */
  private was: { x: number; y: number; at: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly look: FishLook) {
    const baked = canBake(scene);
    const art = (): Art => new Art(scene, baked, true);
    this.tail = art();
    this.body = art();
    this.edges = [art(), art()];
    for (const e of this.edges) e.setVisible(false);
    this.flipper = scene.make.container({}, false).add([this.edges[0].node, this.edges[1].node, this.tail.node, this.body.node]);
    this.label = scene.make.container({}, false).setDepth(LABEL_DEPTH);
    this.object = scene.make.container({}, false).add([this.flipper]);
    this.flipper.y = F.lift;
    this.object.setScale(F.scale);
    this.apply();
  }

  setState(state: Partial<FishState>): void {
    if (this.destroyed) return;
    const next = { ...this.state, ...state };
    next.name = (next.name ?? '').normalize('NFC');
    next.streak = Math.max(0, Math.floor(next.streak) || 0);
    if (next.facing !== this.state.facing) {
      this.turnAt = this.now;
      this.turn = this.turnFrom = { front: -this.turn.front, rear: -this.turn.rear }; // the same fish, seen from its new side
    }
    this.state = next;
    this.apply();
  }

  setPosition(x: number, y: number): void {
    if (this.destroyed) return;
    this.object.setPosition(x, y);
    this.placeLabel();
  }

  setScale(scale: number): void {
    if (this.destroyed) return;
    this.object.setScale(F.scale * scale);
    this.placeLabel();
  }

  tick(timeMs: number, motion: boolean): void {
    if (this.destroyed) return;
    const step = motion ? Math.floor(timeMs / F.rainbowMs) % PHASES : 0;
    if (step !== this.step) {
      this.step = step;
      if (this.state.rainbow) this.paintRainbow();
    }
    this.now = motion ? timeMs : null;
    if (!motion) this.turnAt = null;
    const turn = this.turnAt === null ? null : turnAfter(((timeMs - this.turnAt) / 1000) * F.posesPerSecond, this.turnFrom);
    if (!turn) this.turnAt = null;
    this.turn = turn ?? FACING;
    this.swim(timeMs, motion);
    this.bend();
    this.flipper.y = F.lift + (motion ? Math.sin((timeMs / 1000 + this.phase) * 2.4) * BOB : 0);
  }

  /** Moves the wave on: the faster the fish goes, the wider and the quicker it beats. */
  private swim(timeMs: number, motion: boolean): void {
    const { x, y } = this.object;
    const W = F.swim;
    const dt = this.was ? Math.max(0, Math.min(100, timeMs - this.was.at)) : 0;
    if (!motion) this.effort = 0;
    else if (dt === 0) this.effort = Math.max(W.rest, this.effort);
    else {
      const speed = Math.hypot(x - this.was!.x, y - this.was!.y) / (dt / 1000);
      const goal = W.rest + (1 - W.rest) * Math.min(1, speed / W.fast);
      this.effort += (goal - this.effort) * (1 - Math.exp(-dt / W.easeMs));
      const quick = Math.max(0, (this.effort - W.rest) / (1 - W.rest));
      this.beat = (this.beat + (dt / 1000) * (W.beats[0] + (W.beats[1] - W.beats[0]) * quick) * 2 * Math.PI) % (2 * Math.PI);
    }
    this.was = { x, y, at: timeMs };
  }

  /** Bends every mesh by the one wave, so the tail never leaves the body. */
  private bend(): void {
    const length = lengthOf(this.look, this.level);
    const at = (x: number, out: Column): void => { columnAt(x, length, this.beat + this.phase, this.effort * (this.look.swing ?? 1), this.turn, out); };
    const joint = jointOf(this.look, this.level).x;
    for (const [art, dx] of [[this.tail, joint], [this.edges[0], joint], [this.body, 0], [this.edges[1], 0]] as const) {
      if (art.node instanceof Strip && art.node.visible) art.node.bend(at, dx);
    }
  }

  below(): number {
    return (F.lift + BOB + this.reach().bottom) * this.object.scaleY;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.object.destroy();
    this.label.destroy();
  }

  private reach(): Box {
    const r = reachOf(this.look, this.level, this.state.slimed);
    const e = this.state.edged ? EDGE / 2 : 0;
    return { left: r.left - e, right: r.right + e, top: r.top - e, bottom: r.bottom + e };
  }

  private apply(): void {
    const { name, streak, rainbow, slimed, facing, edged, bare } = this.state;
    this.level = levelOf(streak);
    this.phase = [...this.look.id, ...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 628 / 100;
    this.flipper.scaleX = facing;

    const drawn = `${this.level}:${slimed}:${edged}`;
    const bodyDrawn = `${drawn}:${bare}`;
    if (bodyDrawn !== this.bodyDrawn) {
      this.bodyDrawn = bodyDrawn;
      this.paintBody();
    }
    const tailDrawn = `${drawn}:${rainbow}`;
    if (tailDrawn !== this.tailDrawn) {
      this.tailDrawn = tailDrawn;
      this.tail.unhold(); // a new size, rainbow or ink frees the old rainbow turns
      this.paintTail();
    }
    const labelDrawn = `${name}:${titleOf(streak)}:${rainbow}`;
    if (labelDrawn !== this.labelDrawn) {
      this.labelDrawn = labelDrawn;
      this.buildLabel();
    }
    this.bend();
    this.placeLabel();
  }

  private paintBody(): void {
    const { look, level } = this;
    const { slimed: inked, edged, bare } = this.state;
    const show = (art: Art, style: FishStyle): void => { art.show(keyOf('fish', look, level, style), g => drawBody(g, look, level, style)); };
    const style: FishStyle = { ...PLAIN, inked, bare };
    show(this.body, style);
    const edge: FishStyle = { ...style, edge: true, bare: false };
    const [tail, body] = this.edges;
    if (edged) {
      show(body, edge);
      tail.show(keyOf('fish-tail', look, level, edge), g => drawTail(g, look, level, edge));
      this.atJoint(tail);
    }
    for (const e of this.edges) if (edged) e.setVisible(true); else e.hide();
  }

  private paintTail(): void {
    const { rainbow, slimed: inked } = this.state;
    const { look, level } = this;
    const style: FishStyle = { ...PLAIN, step: rainbow ? this.step : null, inked };
    // a rainbow tail keeps each of its turns baked once, while it has the rainbow
    this.tail.show(keyOf('fish-tail', look, level, style), g => drawTail(g, look, level, style), Infinity, rainbow);
    this.atJoint(this.tail);
  }

  /** A mesh is moved to the joint by its bend. */
  private atJoint(tail: Art): void {
    if (!(tail.node instanceof Strip)) tail.node.setX(jointOf(this.look, this.level).x);
  }

  /** The rainbow moved: the tail's bands and the name's gradient. */
  private paintRainbow(): void {
    this.paintTail();
    this.paintName();
  }

  /** The rainbow name's turn: the Text of this turn is shown, made on first use and never repainted. */
  private paintName(): void {
    const base = this.nameText;
    if (!base || !this.state.rainbow) return;
    const step = this.step;
    let shown = this.phaseTexts[step];
    if (!shown) {
      if (this.phaseTexts.every(t => !t)) shown = base;
      else {
        shown = nameLabel(this.scene, base.text, '#ffffff');
        shown.setPosition(base.x, base.y);
        this.label.add(shown);
      }
      // the gradient is in the text's own units: Phaser draws it under the resolution scale
      const g = shown.context.createLinearGradient(0, 0, shown.width, 0);
      for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, hueCss(k / 6 + step / PHASES));
      shown.setFill(g);
      this.phaseTexts[step] = shown;
    }
    for (const t of this.phaseTexts) t?.setVisible(t === shown);
  }

  private buildLabel(): void {
    this.label.removeAll(true);
    this.nameText = null;
    this.phaseTexts = [];
    const { name, streak } = this.state;
    const make = (text: string, color: string): Phaser.GameObjects.Text => nameLabel(this.scene, text, color);
    const title = titleOf(streak);
    const titleText = title ? make(title, F.titleColor) : null;
    const gap = titleText ? 8 : 0;
    const room = F.box.w - 4 - (titleText ? titleText.width + gap : 0);
    let nameText: Phaser.GameObjects.Text | null = null;
    if (name !== '') {
      nameText = make(name, '#ffffff');
      const chars = characters(name);
      let n = chars.length;
      while (nameText.width > room && n > 1) nameText.setText(`${chars.slice(0, --n).join('').trimEnd()}…`);
    }
    const total = (nameText?.width ?? 0) + (nameText && titleText ? gap : 0) + (titleText?.width ?? 0);
    let x = -total / 2;
    if (nameText) { nameText.x = x; x += nameText.width + gap; }
    if (titleText) titleText.x = x;
    this.label.add([nameText, titleText].filter((t): t is Phaser.GameObjects.Text => t !== null));
    this.nameText = nameText;
    this.paintName();
  }

  /** The label stands clear above everything the fish draws, at the extremes of its bob and its wave. */
  private placeLabel(): void {
    // 1 unit of the stage clear of the fish, whatever its scale
    const top = (F.lift - BOB + this.reach().top) * this.object.scaleY - 1;
    this.label.setPosition(this.object.x, this.object.y + top);
  }
}

/** Room under a name's letters for the edge of a dot below, as in "Ộ". */
const NAME_FOOT = 3;

function nameLabel(scene: Phaser.Scene, text: string, color: string): Phaser.GameObjects.Text {
  return safeText(scene, {
    text,
    style: {
      fontFamily: C.ui.read.stack,
      fontSize: `${F.nameSize}px`,
      fontStyle: C.ui.read.weight,
      color,
      stroke: F.nameInk,
      strokeThickness: 4,
      resolution: stageScale(scene),
      padding: { top: accentRoom(F.nameSize).top, bottom: NAME_FOOT },
    },
  }).setOrigin(0, 1).setY(NAME_FOOT);
}
