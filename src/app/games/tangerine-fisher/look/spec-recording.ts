import Phaser from 'phaser';

export type Box = { left: number; right: number; top: number; bottom: number };
export type Pt = { x: number; y: number };
/** `pts` are the points a call drew through (the corners of its box for a circle or an ellipse); `pad` is half its line width. */
export type Call = { name: string; colour: number; alpha: number; box: Box; pts: Pt[]; pad: number };
/** Everything one Graphics was asked to draw since its last `clear`, in its own space. */
export interface Rec { g: Phaser.GameObjects.Graphics; calls: Call[]; clears: number }

const HANDLED = ['clear', 'fillStyle', 'lineStyle', 'fillPoints', 'strokePoints', 'fillCircle', 'strokeCircle', 'fillEllipse', 'strokeEllipse', 'lineBetween'];

/**
 * A recording stand-in for the fish's Graphics: real Graphics objects (so they sit in a
 * container) whose draw calls keep the box each one covers, a stroke padded by half its line
 * width, with the colour and alpha it draws in. Headless Phaser renders nothing, so a fish is
 * checked by these boxes, not by pixels. Every other draw method of Graphics throws, so a new kind
 * of call fails here first instead of escaping the box checks.
 */
export function recording(scene: Phaser.Scene, recs: Rec[]): void {
  const make = scene.make.graphics.bind(scene.make);
  spyOn(scene.make, 'graphics').and.callFake(((options?: object, addToScene?: boolean) => {
    const g = make(options as never, addToScene) as unknown as Record<string, unknown>;
    const rec: Rec = { g: g as unknown as Phaser.GameObjects.Graphics, calls: [], clears: 0 };
    let fill = 0;
    let fillAlpha = 1;
    let line = 0;
    let lineAlpha = 1;
    let lw = 0;
    const add = (name: string, xs: number[], ys: number[], pad: number, poly?: Pt[]) => {
      const stroke = name.startsWith('stroke') || name === 'lineBetween';
      rec.calls.push({
        name, colour: stroke ? line : fill, alpha: stroke ? lineAlpha : fillAlpha,
        box: { left: Math.min(...xs) - pad, right: Math.max(...xs) + pad, top: Math.min(...ys) - pad, bottom: Math.max(...ys) + pad },
        pts: poly ?? [{ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.min(...ys) }, { x: Math.min(...xs), y: Math.max(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }],
        pad,
      });
      return g;
    };
    const pts = (name: string, pad: () => number) => (p: Pt[]) => add(name, p.map(q => q.x), p.map(q => q.y), pad(), p);
    const circle = (name: string, pad: () => number) => (x: number, y: number, r: number) => add(name, [x - r, x + r], [y - r, y + r], pad());
    const ellipse = (name: string, pad: () => number) => (x: number, y: number, w: number, h: number) => add(name, [x - w / 2, x + w / 2], [y - h / 2, y + h / 2], pad());
    Object.assign(g, {
      clear: () => { rec.calls.length = 0; rec.clears++; return g; },
      fillStyle: (c: number, a = 1) => { fill = c; fillAlpha = a; return g; },
      lineStyle: (w: number, c: number, a = 1) => { lw = w; line = c; lineAlpha = a; return g; },
      fillPoints: pts('fillPoints', () => 0), strokePoints: pts('strokePoints', () => lw / 2),
      fillCircle: circle('fillCircle', () => 0), strokeCircle: circle('strokeCircle', () => lw / 2),
      fillEllipse: ellipse('fillEllipse', () => 0), strokeEllipse: ellipse('strokeEllipse', () => lw / 2),
      lineBetween: (x1: number, y1: number, x2: number, y2: number) => add('lineBetween', [x1, x2], [y1, y2], lw / 2),
    });
    for (const name in Phaser.GameObjects.Graphics.prototype) {
      if (/^(fill|stroke|line|arc|slice|begin|close|move|path|generate)/.test(name) && !(name in g && HANDLED.includes(name))) {
        g[name] = () => { throw new Error(`the fish drew with Graphics.${name}, which the box checks do not see`); };
      }
    }
    recs.push(rec);
    return g;
  }) as never);
}

export function union(boxes: Box[]): Box {
  return {
    left: Math.min(...boxes.map(b => b.left)), right: Math.max(...boxes.map(b => b.right)),
    top: Math.min(...boxes.map(b => b.top)), bottom: Math.max(...boxes.map(b => b.bottom)),
  };
}

export const area = (b: Box): number => (b.right - b.left) * (b.bottom - b.top);

