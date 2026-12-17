import Phaser from 'phaser';
import { C } from '../constants';
import { soundOf } from '../sound';

/**
 * The widget kit, and the only place that draws. Scenes compose these; they never touch a
 * Graphics object themselves.
 */

const UI = C.ui;

/**
 * Stage units are 1600 by 900. The canvas is that times the pixel ratio, so the camera zooms
 * by the ratio and every scene calls this first. Returns the ratio for text resolution.
 */
export function setupStage(scene: Phaser.Scene): number {
  const ratio = stageScale(scene);
  scene.cameras.main.setZoom(ratio).centerOn(UI.stage.w / 2, UI.stage.h / 2);
  scene.cameras.main.setBackgroundColor(UI.colors.seaBottom);
  return ratio;
}

export function stageScale(scene: Phaser.Scene): number {
  return scene.scale.gameSize.width / UI.stage.w;
}

/**
 * Destroys everything `scene` shows. Never `scene.children.removeAll(true)`: on a scene's list the argument only skips
 * a callback, so nothing is destroyed and a button taken off the list still takes presses.
 */
export function clearScene(scene: Phaser.Scene): void {
  for (const o of [...scene.children.list]) o.destroy();
}

/** The sea: a gradient from the surface down, in bands, with a foam line at the surface. */
export function backdrop(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const { w, h } = UI.stage;
  const { bands, surfaceY } = UI.sea;
  const top = Phaser.Display.Color.ValueToColor(UI.colors.seaTop);
  const bottom = Phaser.Display.Color.ValueToColor(UI.colors.seaBottom);
  const g = scene.add.graphics();
  const bandH = h / bands;
  for (let i = 0; i < bands; i++) {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(top, bottom, bands - 1, i);
    g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1).fillRect(0, i * bandH, w, bandH + 1);
  }
  g.fillStyle(UI.colors.foam, 0.5).fillRect(0, surfaceY, w, 4);
  return g;
}

/** A flat translucent rectangle: a tile behind a group of drawings, or a slot's marked area. */
export function plate(scene: Phaser.Scene, x: number, y: number, w: number, h: number, color: number = 0xffffff, alpha = 0.14, edge = 0xffffff): Phaser.GameObjects.Graphics {
  return scene.add.graphics()
    .fillStyle(color, alpha).fillRoundedRect(x, y, w, h, 10)
    .lineStyle(2, edge, Math.min(1, alpha * 3)).strokeRoundedRect(x, y, w, h, 10);
}

/** Clips what `target` draws to a rectangle of the scene (x, y, width, height in stage units): a tile that shows only part of a bigger drawing. */
export function clip(scene: Phaser.Scene, target: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number): void {
  const shape = scene.make.graphics({}, false).fillStyle(0xffffff, 1).fillRect(x, y, w, h);
  target.setMask(shape.createGeometryMask());
  // the shape is on no display list, so nothing else would destroy it
  target.once(Phaser.GameObjects.Events.DESTROY, () => shape.destroy());
}

/** A cream board with an edge. `x, y` is the top left. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Graphics {
  return scene.add.graphics()
    .fillStyle(UI.colors.creamEdge, 1).fillRoundedRect(x - UI.panel.edge, y - UI.panel.edge, w + 2 * UI.panel.edge, h + 2 * UI.panel.edge, UI.panel.radius + UI.panel.edge)
    .fillStyle(UI.colors.cream, 1).fillRoundedRect(x, y, w, h, UI.panel.radius);
}

/** One row of a list: a white bar. `x, y` is the top left. */
export function listRow(scene: Phaser.Scene, x: number, y: number, w: number, h = UI.row.h): Phaser.GameObjects.Graphics {
  return scene.add.graphics().fillStyle(UI.colors.row, 1).fillRoundedRect(x, y, w, h, UI.row.radius);
}

export interface LabelOptions {
  size?: number;
  color?: string;
  /** 0 left, 0.5 centre, 1 right. Default 0.5. */
  originX?: number;
  originY?: number;
  bold?: boolean;
  /** Text a person typed: `C.ui.read`, which has the Vietnamese letters. */
  typed?: boolean;
}

export function label(scene: Phaser.Scene, x: number, y: number, text: string, opts: LabelOptions = {}): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, {
      fontFamily: opts.typed ? UI.read.stack : UI.font.stack,
      fontSize: `${opts.size ?? UI.font.body}px`,
      fontStyle: opts.typed ? UI.read.weight : opts.bold ? 'bold' : 'normal',
      color: opts.color ?? UI.colors.text,
      resolution: stageScale(scene),
    })
    .setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5);
}

/** A label that wraps at `width` stage units. */
export function wrapText(scene: Phaser.Scene, x: number, y: number, text: string, width: number, opts: LabelOptions = {}): Phaser.GameObjects.Text {
  return label(scene, x, y, text, opts).setWordWrapWidth(width, true).setAlign(opts.originX === 0 ? 'left' : 'center');
}

/** A label that ends in an ellipsis when it is wider than `width`: for names the scene does not control. */
export function clipped(scene: Phaser.Scene, x: number, y: number, text: string, width: number, opts: LabelOptions = {}): Phaser.GameObjects.Text {
  const t = label(scene, x, y, text, opts);
  if (t.width <= width) return t;
  let cut = text;
  while (cut.length > 1 && t.width > width) t.setText(`${(cut = cut.slice(0, -1)).trimEnd()}…`);
  return t;
}

/** `color` with each channel scaled by `k`: the colour of a held button. */
function shaded(color: number, k: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return Phaser.Display.Color.GetColor(Math.round(c.red * k), Math.round(c.green * k), Math.round(c.blue * k));
}

/**
 * Phaser sends a game object no event for a press released over another object or off the canvas, so a button listens to
 * the scene's input for the release. Returns what the button calls at each press: it arms the listeners, which stay armed
 * until the next release of any pointer that the button's own scene hears (or the button's destruction), and `release` then
 * ends the look. A release taken by a scene above (the Sideways cover) is not heard, and the look stays until the next one.
 * Paint only: it never decides whether the button fires.
 */
function releaseWatcher(scene: Phaser.Scene, c: Phaser.GameObjects.Container, release: () => void): () => void {
  const input = scene.input;
  let armed = false;
  const stop = (): void => {
    armed = false;
    input.off(Phaser.Input.Events.POINTER_UP, fire);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, fire);
  };
  function fire(): void {
    stop();
    release();
  }
  c.once(Phaser.GameObjects.Events.DESTROY, stop);
  return () => {
    if (armed) return;
    armed = true;
    input.on(Phaser.Input.Events.POINTER_UP, fire);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, fire);
  };
}

export interface Button extends Phaser.GameObjects.Container {
  setDisabled(disabled: boolean): Button;
  setLabel(text: string): Button;
  /** Ends the held look at once (paint only, the action is not touched): for a press that became a drag. */
  release(): Button;
}

export interface ButtonOptions {
  w?: number;
  h?: number;
  size?: number;
  disabled?: boolean;
  /** Teal instead of tangerine, for a quiet command. */
  quiet?: boolean;
  /** Red instead of tangerine, for a command that cannot be undone. */
  danger?: boolean;
  /** Asked at the release, with the pointer when there is one: a press that gets `false` is not a tap. For a button in a clipped list, which must not take presses outside its clip. */
  guard?: (pointer?: Phaser.Input.Pointer) => boolean;
}

/**
 * A pointer-only button: hover lights it, a press and release on it calls `onTap`. A disabled
 * button is grey and ignores the pointer. The caption keeps the case it is given.
 */
export function button(scene: Phaser.Scene, x: number, y: number, text: string, onTap: () => void, opts: ButtonOptions = {}): Button {
  const w = opts.w ?? UI.button.w;
  const h = opts.h ?? UI.button.h;
  const bg = scene.add.graphics();
  const caption = label(scene, 0, 0, text, { size: opts.size ?? UI.font.button, bold: true, color: UI.colors.onAccent });
  const container = scene.add.container(x, y, [bg, caption]) as Button;
  let disabled = false;
  let hovered = false;
  let pressed = false;
  let held = false;

  const paint = (): void => {
    const base = opts.danger ? UI.colors.dangerFill : opts.quiet ? UI.colors.teal : UI.colors.tangerine;
    const lit = opts.danger ? UI.colors.dangerHover : opts.quiet ? UI.colors.teal : UI.colors.tangerineHover;
    const down = held && !disabled;
    const fill = disabled ? UI.colors.disabled : down ? shaded(hovered ? lit : base, UI.button.press.shade) : hovered ? lit : base;
    // held: the face dips; the hit box (the container's size) stays where it was
    const dip = down ? UI.button.press.dip : 0;
    bg.clear().fillStyle(fill, 1).fillRoundedRect(-w / 2, -h / 2 + dip, w, h, UI.button.radius);
    caption.setY(dip);
    caption.setColor(disabled ? UI.colors.muted : UI.colors.onAccent);
  };

  container.setSize(w, h);
  container.setInteractive({ useHandCursor: true });
  container.on('pointerover', () => { hovered = true; paint(); });
  // `held` is the look only (paint); `pressed` alone decides the action
  const watch = releaseWatcher(scene, container, () => { held = false; paint(); });
  container.on('pointerout', () => { hovered = false; pressed = false; held = false; paint(); });
  container.on('pointerdown', () => { pressed = true; held = true; paint(); watch(); });
  container.on('pointerup', (pointer?: Phaser.Input.Pointer) => {
    const tap = pressed && !disabled && (opts.guard?.(pointer) ?? true);
    pressed = false;
    held = false;
    paint();
    if (tap) {
      const sound = soundOf(scene); // taken before the action: the speaker is heard when it switches on, not off
      onTap();
      sound.fx('press');
    }
  });

  container.setDisabled = (value: boolean) => {
    const under = hovered; // turned off under the pointer it gets no pointerout, so its hand cursor is put back here
    disabled = value;
    hovered = false;
    pressed = false;
    held = false;
    if (value) container.disableInteractive(under); else container.setInteractive({ useHandCursor: true });
    paint();
    return container;
  };
  container.release = () => {
    held = false;
    paint();
    return container;
  };
  container.setLabel = (value: string) => {
    caption.setText(value);
    return container;
  };

  if (opts.disabled) container.setDisabled(true); else paint();
  return container;
}

export type Icon = 'gear' | 'close' | 'left' | 'right' | 'sound-on' | 'sound-off';

export interface IconOptions {
  /** Grey, and takes no press. */
  disabled?: boolean;
  /** The plate's colour instead of the navy; the plate's alpha is then 1 unless `alpha` says otherwise. */
  plate?: number;
}

/**
 * A square button with a drawn white icon and no caption, on a navy plate of `alpha`: the round's settings (a gear), its
 * panel's close (a cross), a list's Previous and Next (a left and a right chevron) and the sound switch (a speaker, with waves
 * when on and a cross when off). A press and release on it calls
 * `onTap`; hover lights the plate. Named by its icon (`name`), which specs find it by. A disabled one is grey, takes no
 * hit (`input` is null) and ignores a press sent to it.
 */
export function iconButton(scene: Phaser.Scene, x: number, y: number, size: number, icon: Icon, onTap: () => void, alpha = 0.85, opts: IconOptions = {}): Phaser.GameObjects.Container {
  const bg = scene.add.graphics();
  const art = scene.add.graphics();
  const c = scene.add.container(x, y, [bg, art]).setName(icon);
  const disabled = opts.disabled ?? false;
  const plate = disabled ? UI.colors.disabled : opts.plate ?? UI.colors.navy;
  const plateAlpha = disabled ? 1 : alpha;
  const ink = disabled ? UI.colors.disabledInk : 0xffffff;
  let hovered = false;
  let pressed = false;
  let held = false;
  const paint = (): void => {
    const down = held && !disabled;
    const a = down ? 1 : hovered ? Math.min(1, plateAlpha + 0.2) : plateAlpha;
    const dip = down ? UI.button.press.dip : 0;
    bg.clear().fillStyle(down ? shaded(plate, UI.button.press.shade) : plate, a).fillRoundedRect(-size / 2, -size / 2 + dip, size, size, size * 0.22)
      .lineStyle(2, ink, disabled ? 0.6 : 0.45).strokeRoundedRect(-size / 2, -size / 2 + dip, size, size, size * 0.22);
    art.setY(dip);
  };
  if (icon === 'gear') {
    // eight square-cut teeth round a wheel, and its hole in the plate's navy
    const outer = size * 0.3;
    const rim = size * 0.215;
    const teeth = 8;
    const pts: Phaser.Types.Math.Vector2Like[] = [];
    for (let k = 0; k < teeth; k++) {
      const at = (k * 2 * Math.PI) / teeth;
      const w = Math.PI / teeth;
      for (const [r, da] of [[rim, -0.62 * w], [outer, -0.36 * w], [outer, 0.36 * w], [rim, 0.62 * w]] as const) {
        pts.push({ x: r * Math.cos(at + da), y: r * Math.sin(at + da) });
      }
    }
    art.fillStyle(0xffffff, 1).fillPoints(pts, true).fillStyle(UI.colors.navy, 1).fillCircle(0, 0, size * 0.095);
  } else if (icon === 'close') {
    const d = size * 0.19;
    art.lineStyle(size * 0.085, 0xffffff, 1).lineBetween(-d, -d, d, d).lineBetween(-d, d, d, -d);
  } else if (icon === 'sound-on' || icon === 'sound-off') {
    // a speaker (a box and a cone): two sound waves when on, a cross when off; the whole drawing is centred on the plate
    art.fillStyle(ink, 1).fillRect(-0.24 * size, -0.08 * size, 0.12 * size, 0.16 * size)
      .fillPoints([{ x: -0.12 * size, y: -0.08 * size }, { x: 0.02 * size, y: -0.2 * size }, { x: 0.02 * size, y: 0.2 * size }, { x: -0.12 * size, y: 0.08 * size }], true);
    art.lineStyle(size * 0.07, ink, 1);
    if (icon === 'sound-on') {
      for (const r of [0.13, 0.24]) art.beginPath().arc(0.02 * size, 0, r * size, -0.9, 0.9).strokePath();
    } else {
      const d = 0.09 * size;
      art.lineBetween(0.17 * size - d, -d, 0.17 * size + d, d).lineBetween(0.17 * size - d, d, 0.17 * size + d, -d);
    }
  } else {
    // a chevron: two strokes meeting at the tip, the pair centred on the plate
    const h = size * 0.1;
    const v = size * 0.17;
    const dir = icon === 'left' ? -1 : 1;
    art.lineStyle(size * 0.1, ink, 1).beginPath().moveTo(-dir * h, -v).lineTo(dir * h, 0).lineTo(-dir * h, v).strokePath();
  }
  paint();
  c.setSize(size, size);
  // its children are Graphics, which have no bounds: a Container of them alone would measure (0, 0, 0, 0)
  c.getBounds = <O extends Phaser.Geom.Rectangle>(out?: O): O => (out ?? new Phaser.Geom.Rectangle()).setTo(c.x - size / 2, c.y - size / 2, size, size) as O;
  if (!disabled) c.setInteractive({ useHandCursor: true });
  c.on('pointerover', () => { hovered = true; paint(); });
  // `held` is the look only (paint); `pressed` alone decides the action
  const watch = releaseWatcher(scene, c, () => { held = false; paint(); });
  c.on('pointerout', () => { hovered = false; pressed = false; held = false; paint(); });
  c.on('pointerdown', () => { pressed = true; held = true; paint(); watch(); });
  c.on('pointerup', () => {
    const tap = pressed && !disabled;
    pressed = false;
    held = false;
    paint();
    if (tap) {
      const sound = soundOf(scene); // taken before the action: the speaker is heard when it switches on, not off
      onTap();
      sound.fx('press');
    }
  });
  return c;
}

/** A filled circle with a thin white edge: a medal's disc behind a place. */
export function disc(scene: Phaser.Scene, x: number, y: number, r: number, color: number): Phaser.GameObjects.Graphics {
  return scene.add.graphics().fillStyle(color, 1).fillCircle(x, y, r).lineStyle(2, 0xffffff, 0.9).strokeCircle(x, y, r);
}

/**
 * A filled triangle `size` wide, centred on (`x`, `y`), pointing up or down: a place gained or lost (Oswald has no
 * arrow letters). `color` is a number, as for `disc`.
 */
export function arrow(scene: Phaser.Scene, x: number, y: number, size: number, up: boolean, color: number): Phaser.GameObjects.Graphics {
  const w = size / 2;
  const h = size * 0.45;
  const g = scene.add.graphics().fillStyle(color, 1);
  return up ? g.fillTriangle(x, y - h, x - w, y + h, x + w, y + h) : g.fillTriangle(x, y + h, x - w, y - h, x + w, y - h);
}
