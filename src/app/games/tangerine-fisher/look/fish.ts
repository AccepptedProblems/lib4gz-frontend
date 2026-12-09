import Phaser from 'phaser';
import { C } from '../constants';
import { FISH, FishLook, lookOf } from './fish-catalogue';
import { drawBody, drawSlime, drawTail, growth, hueCss, PHASES, shapeOf, tailRise } from './fish-draw';
import { Art, canBake, characters, safeText } from './bake';
import { Box, offset, union } from './ink';
import { LAYER } from './layers';
import { stageScale } from './ui';

/**
 * The only thing a scene may import from the fish drawings. A scene asks for a fish, tells it
 * its state and moves it; it never draws. An image file can replace these drawings later
 * without a scene changing, as long as it keeps this interface.
 */

const F = C.fish;

export interface FishState {
  /** Shown above the fish. Typed by a person: may hold Vietnamese letters. */
  name: string;
  /** The right answers in a row. Sets the fatness and the title. */
  streak: number;
  /** The moving rainbow on the tail and the name. */
  rainbow: boolean;
  /** The see-through green goo. */
  slimed: boolean;
  /** 1 faces right, -1 faces left. */
  facing: 1 | -1;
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

/**
 * How many times the plain fish a fish of this streak is drawn, in length and height: 1 to 3. A holder such as the
 * octopus sizes itself by it. The plain fish itself is drawn at `C.fish.scale`.
 */
export function sizeOf(streak: number): number {
  return growth(fatnessOf(streak));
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
export function fishPortrait(scene: Phaser.Scene, lookId: string, size: number, fatness = 0): Phaser.GameObjects.Container {
  const look = lookOf(lookId);
  const fat = fatnessOf(fatness);
  const baked = canBake(scene);
  const tail = new Art(scene, baked);
  const body = new Art(scene, baked);
  const b = body.show(`fish:${look.id}:${fat}`, g => drawBody(g, look, fat));
  const tb = tail.show(tailKey(look, fat, null, false), g => drawTail(g, look, fat, { phase: null, slimed: false }));
  const J = shapeOf(look, fat).J;
  const box = union(b, offset(tb, J.x, J.y));
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  tail.node.setPosition(J.x - cx, J.y - cy);
  body.node.setPosition(-cx, -cy);
  return scene.make.container({}, false).add([tail.node, body.node]).setScale(size / Math.max(box.right - box.left, box.bottom - box.top));
}

function tailKey(look: FishLook, fat: number, step: number | null, slimed: boolean): string {
  return `fish-tail:${look.id}:${fat}:${step === null ? 'own' : step}${slimed ? ':slime' : ''}`;
}

/** The tail's turn at its widest, in radians, for a fish of fatness `fat`. */
function flapOf(fat: number): number {
  return 0.26 * (1 - 0.5 * (fat / F.maxFatness));
}
/** How far the body bobs, up and down. */
const BOB = 2.5;

class FishView implements Fish {
  readonly object: Phaser.GameObjects.Container;
  private readonly flipper: Phaser.GameObjects.Container;
  private readonly tail: Art;
  private readonly body: Art;
  private readonly slime: Art;
  readonly label: Phaser.GameObjects.Container;
  private labelDy = 0;
  private nameText: Phaser.GameObjects.Text | null = null;
  /** A rainbow name has one Text per turn, each painted once, made when its turn first comes. */
  private phaseTexts: (Phaser.GameObjects.Text | undefined)[] = [];
  private destroyed = false;

  private state: FishState = { name: '', streak: 0, rainbow: false, slimed: false, facing: 1 };
  /** What is drawn now. */
  private fat = -1;
  private tailDrawn = '';
  private slimeDrawn = '';
  private labelDrawn = '';
  private bodyBox: Box = { left: 0, right: 0, top: 0, bottom: 0 };
  private tailBox: Box = { left: 0, right: 0, top: 0, bottom: 0 };
  private slimeBox: Box = { left: 0, right: 0, top: 0, bottom: 0 };
  /** The rainbow's turn: how many `rainbowMs` of time have passed, 0 when still. */
  private step = 0;
  /** Keeps neighbours from swimming in step. */
  private phase = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly look: FishLook) {
    const baked = canBake(scene);
    this.tail = new Art(scene, baked);
    this.body = new Art(scene, baked);
    this.slime = new Art(scene, baked);
    this.slime.node.setVisible(false);
    this.flipper = scene.make.container({}, false).add([this.tail.node, this.body.node, this.slime.node]);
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
    if (motion) {
      const p = timeMs / 1000 + this.phase;
      this.tail.node.rotation = Math.sin(p * 7) * flapOf(this.fat);
      this.flipper.y = F.lift + Math.sin(p * 2.4) * BOB;
    } else {
      this.tail.node.rotation = 0;
      this.flipper.y = F.lift;
    }
  }

  below(): number {
    const J = shapeOf(this.look, this.fat).J;
    // the tail turns about the joint by up to its flap either way: the lowest corner of its box, turned
    const flap = flapOf(this.fat);
    const t = this.tailBox;
    let tail = -Infinity;
    for (const a of [-flap, flap]) for (const x of [t.left, t.right]) for (const y of [t.top, t.bottom]) tail = Math.max(tail, x * Math.sin(a) + y * Math.cos(a));
    const bottom = Math.max(this.bodyBox.bottom, J.y + tail, this.state.slimed ? this.slimeBox.bottom : -Infinity);
    return (F.lift + BOB + bottom) * this.object.scaleY;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.object.destroy();
    this.label.destroy();
  }

  private apply(): void {
    const { name, streak, rainbow, slimed, facing } = this.state;
    const fat = fatnessOf(streak);
    const fatChanged = fat !== this.fat;
    this.fat = fat;
    this.phase = [...this.look.id, ...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 628 / 100;
    this.flipper.scaleX = facing;

    if (fatChanged) this.bodyBox = this.body.show(`fish:${this.look.id}:${fat}`, g => drawBody(g, this.look, fat));
    const slimeDrawn = slimed ? String(fat) : '';
    if (slimeDrawn !== this.slimeDrawn) {
      this.slimeDrawn = slimeDrawn;
      if (slimed) this.slimeBox = this.slime.show(`fish-slime:${this.look.id}:${fat}`, g => drawSlime(g, this.look, fat));
      if (slimed) this.slime.setVisible(true); else this.slime.hide();
    }
    const tailDrawn = `${fat}:${rainbow}:${slimed}`;
    if (tailDrawn !== this.tailDrawn) {
      this.tailDrawn = tailDrawn;
      this.tail.unhold(); // a new fatness, rainbow or slime frees the old rainbow turns
      this.paintTail();
    }
    const labelDrawn = `${name}:${titleOf(streak)}:${rainbow}`;
    if (labelDrawn !== this.labelDrawn) {
      this.labelDrawn = labelDrawn;
      this.buildLabel();
    }
    this.placeLabel();
  }

  private paintTail(): void {
    const { rainbow, slimed } = this.state;
    const fat = this.fat;
    const J = shapeOf(this.look, fat).J;
    const phase = rainbow ? this.step / PHASES : null;
    // a rainbow tail keeps each of its turns baked once, while it has the rainbow
    const box = this.tail.show(tailKey(this.look, fat, rainbow ? this.step : null, slimed), g => drawTail(g, this.look, fat, { phase, slimed }), Infinity, rainbow);
    this.tail.node.setPosition(J.x, J.y);
    this.tailBox = box;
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

  /** The label stands clear above everything the fish draws, at the extremes of its bob and its tail's flap. */
  private placeLabel(): void {
    const tailTop = shapeOf(this.look, this.fat).J.y + tailRise(this.look, this.fat, flapOf(this.fat));
    const top = Math.min(this.bodyBox.top, tailTop, this.state.slimed ? this.slimeBox.top : 0);
    // 1 unit of the stage clear of the fish, whatever its scale
    this.labelDy = F.lift - BOB + top;
    this.label.setPosition(this.object.x, this.object.y + this.labelDy * this.object.scaleY - 1);
  }
}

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
    },
  }).setOrigin(0, 1);
}
