import Phaser from 'phaser';
import { mulberry32 } from '../engine/seed';
import { stageScale } from '../scenes/stage';
import { paintTexture } from './canvas';

type Ctx = CanvasRenderingContext2D;
type Rand = () => number;

export const LINE = '#2A1A47';
const YELLOW = '#FFD028';
const YELLOW_DEEP = '#F29A12';

function mix(a: string, b: string, t: number): string {
  const at = (c: string, i: number): number => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

const tones = (c: string): [light: string, mid: string, shade: string] => [c, mix(c, '#8FB0F2', 0.36), mix(c, '#6F93E4', 0.6)];

function dots(ctx: Ctx, circles: [x: number, y: number, r: number][], dx: number, dy: number, k: number, colour: string): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const [x, y, r] of circles) {
    ctx.moveTo(x + dx * r + r * k, y + dy * r);
    ctx.arc(x + dx * r, y + dy * r, r * k, 0, 2 * Math.PI);
  }
  ctx.fill();
}

/** A heap of round lobes on `y`, `w` wide and about `h` tall: row by row from the back, each row its shade, then its middle tone, then its light, shifted up and left. */
export function cumulus(ctx: Ctx, rand: Rand, x: number, y: number, w: number, h: number, fill: string, count = 26, rows = 4): void {
  const [light, mid, shade] = tones(fill);
  const lobes: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const t = rand() * 2 - 1;
    const swell = Math.pow(1 - Math.abs(t) ** 1.7, 0.8);
    const up = rand() * h * swell;
    const r = w * (0.05 + 0.07 * rand()) * (0.65 + 0.5 * swell);
    lobes.push([x + t * w * 0.46, y - up * 0.86 - r * 0.3, r]);
  }
  for (let i = 0; i < 9; i++) lobes.push([x + (i / 8 - 0.5) * w * 0.98, y - w * 0.02, w * 0.075 + rand() * w * 0.03]);
  lobes.sort((p, q) => p[1] - q[1]);
  const per = Math.ceil(lobes.length / rows);
  for (let i = 0; i < rows; i++) {
    const row = lobes.slice(i * per, i * per + per);
    dots(ctx, row, 0, 0, 1, shade);
    dots(ctx, row, -0.07, -0.09, 0.93, mid);
    dots(ctx, row, -0.15, -0.2, 0.84, light);
  }
}

export function cloud(ctx: Ctx, rand: Rand, x: number, y: number, w: number, fill = '#FFFFFF'): void {
  cumulus(ctx, rand, x + w / 2, y + w * 0.4, w * 0.9, w * 0.2, fill, w > 260 ? 34 : 16, w > 260 ? 4 : 2);
}

/** A bank of cloud from edge to edge, solid from `y` down to `bottom`. */
export function bank(ctx: Ctx, rand: Rand, w: number, y: number, r: number, fill: string, bottom: number): void {
  const [light, mid, shade] = tones(fill);
  const lobes: [number, number, number][] = [];
  for (let x = -r * 0.5; x < w + r;) {
    const k = r * (0.55 + rand() * 0.5);
    lobes.push([x, y + r * 0.35 - rand() * r * 0.3, k]);
    x += k * 1.05;
  }
  dots(ctx, lobes, 0, 0, 1, shade);
  dots(ctx, lobes, -0.07, -0.09, 0.94, mid);
  dots(ctx, lobes, -0.14, -0.18, 0.86, light);
  ctx.fillRect(0, y + r * 0.35, w, bottom - y - r * 0.35);
}

/** The storm's bolt, `h` tall, the middle of its top at `x`, `y`; a large one has an ink edge and a lit side. */
export function bolt(ctx: Ctx, x: number, y: number, h: number, fill = YELLOW, edged = h > 44): void {
  const s = h / 100;
  ctx.beginPath();
  [[38, 0], [4, 56], [28, 56], [16, 100], [62, 38], [36, 38], [56, 0]].forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(x + (px - 32) * s, y + py * s); else ctx.lineTo(x + (px - 32) * s, y + py * s);
  });
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.fillStyle = fill;
  ctx.strokeStyle = edged ? LINE : fill;
  ctx.lineWidth = edged ? Math.min(8, h * 0.028 + 1.5) : h * 0.05;
  ctx.fill();
  ctx.stroke();
  if (h <= 150) return;
  ctx.fillStyle = '#FFF3B0';
  ctx.beginPath();
  ctx.moveTo(x + 0.05 * h, y + 0.045 * h);
  ctx.lineTo(x - 0.23 * h, y + 0.5 * h);
  ctx.lineTo(x - 0.18 * h, y + 0.5 * h);
  ctx.lineTo(x + 0.115 * h, y + 0.045 * h);
  ctx.fill();
}

const path = (ctx: Ctx, d: string, fill: string | null, stroke: string | null = null, width = 1): void => {
  const p = new Path2D(d);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(p); }
};

/** The question balloon about its middle `x`, `y`, the envelope `r` in radius; the basket ends 1.95 `r` under it. */
export function balloon(ctx: Ctx, x: number, y: number, r: number): void {
  const lw = r > 24 ? 1.1 : 1.8;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 10, r / 10);
  path(ctx, 'M-4 9L-2.5 15M4 9L2.5 15', null, LINE, lw);
  path(ctx, 'M-3 14.5H3V19H-3Z', '#F23645', LINE, lw);
  path(ctx, 'M-10 0A10 10 0 0 1 10 0C10 5.5 5 8 4 11H-4C-5 8 -10 5.5 -10 0Z', YELLOW, LINE, lw);
  path(ctx, 'M4 -9A10 10 0 0 1 10 0C10 5.5 5 8 4 11H1C7 5 8 -4 4 -9Z', YELLOW_DEEP);
  path(ctx, 'M-3 -2.5A3.2 3.2 0 1 1 1 1Q0 1.8 0 3.2', null, LINE, 2.2);
  path(ctx, 'M-1.3 6.6A1.3 1.3 0 1 0 1.3 6.6A1.3 1.3 0 1 0 -1.3 6.6Z', LINE);
  ctx.restore();
}

export type Mood = 'happy' | 'oh';

/** Splash, a small cloud with a drop of water for a tuft: 146 by 122 units at `scale`, her top left at `x`, `y`. */
export function splashCloud(ctx: Ctx, x: number, y: number, scale: number, mood: Mood): void {
  const lobes: [number, number, number][] = [[34, 40, 26], [62, 24, 32], [98, 28, 30], [124, 44, 22], [78, 46, 30]];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-3.5, 45);
  ctx.fillStyle = LINE;
  for (const [a, b, r] of lobes) { ctx.beginPath(); ctx.arc(a, b, r + 4.5, 0, 2 * Math.PI); ctx.fill(); }
  path(ctx, 'M78 -42C94 -24 98 -13 98 -4A20 20 0 0 1 58 -4C58 -13 62 -24 78 -42Z', '#19B8E6', LINE, 4.5);
  path(ctx, 'M68 -4A10 10 0 0 0 74 6', null, '#fff', 4);
  dots(ctx, lobes, 0, 0, 1, '#B7C9F4');
  ctx.fillStyle = '#fff';
  for (const [a, b, r] of lobes) { ctx.beginPath(); ctx.arc(a - 2.5, b - 4, r * 0.9, 0, 2 * Math.PI); ctx.fill(); }
  const oval = (cx: number, cy: number, rx: number, ry: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
  };
  for (const a of [58, 96]) {
    oval(a, 36, 9, 12, LINE);
    oval(a, 42, 6, 5, '#2F8FF0');
    oval(a - 3, 31, 3.8, 3.8, '#fff');
  }
  if (mood === 'happy') path(ctx, 'M69 49Q77 61 85 49Z', '#8E2036', LINE, 3);
  else path(ctx, 'M72 54A5 6 0 1 0 82 54A5 6 0 1 0 72 54Z', '#8E2036', LINE, 3);
  ctx.globalAlpha = 0.7;
  oval(44, 49, 7, 4, '#FF8C98');
  oval(110, 49, 7, 4, '#FF8C98');
  ctx.restore();
}

export const SPLASH_BOX = { w: 151, h: 124 };

const ICONS = {
  back: 'M14.5 5.5L8 12l6.5 6.5', check: 'M5 12.5l4.5 4.5L19 7.5', arrow: 'M5 12h13M13 6.5l5.5 5.5-5.5 5.5', up: 'M12 19V6M6 11.5L12 5.5l6 6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11', plus: 'M12 5.5v13M5.5 12h13', next: 'M9.5 5.5L16 12l-6.5 6.5',
  sound: 'M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11', mute: 'M16.5 9.5l5 5M21.5 9.5l-5 5', lock: 'M8 11V8a4 4 0 0 1 8 0v3',
} as const;
const SOLID: Partial<Record<IconName, string>> = {
  sound: 'M4 9v6h4l5 4V5L8 9H4Z', mute: 'M4 9v6h4l5 4V5L8 9H4Z',
  lock: 'M7.5 11H16.5A2.5 2.5 0 0 1 19 13.5V17.5A2.5 2.5 0 0 1 16.5 20H7.5A2.5 2.5 0 0 1 5 17.5V13.5A2.5 2.5 0 0 1 7.5 11Z',
};
export type IconName = keyof typeof ICONS;

/** A canvas texture `w` by `h` stage px, painted once per game and size in units of which `units` are `w`. */
export function painted(scene: Phaser.Scene, name: string, w: number, h: number, units: number, paint: (ctx: Ctx) => void): string {
  const ratio = stageScale(scene);
  const key = `paint-${name}@${Math.round(w * ratio)}`;
  if (scene.textures.exists(key)) return key;
  const made = paintTexture(scene.textures, key, Math.ceil(w * ratio), Math.ceil(h * ratio), (ctx) => {
    ctx.scale((w * ratio) / units, (w * ratio) / units);
    paint(ctx);
  });
  if (!made) throw new Error(`could not create the ${name} texture`);
  return key;
}

function paintedImage(scene: Phaser.Scene, x: number, y: number, key: string): Phaser.GameObjects.Image {
  return scene.add.image(x, y, key).setScale(1 / stageScale(scene));
}

export function icon(scene: Phaser.Scene, x: number, y: number, name: IconName, size: number, colour: string, width = 3): Phaser.GameObjects.Image {
  return paintedImage(scene, x, y, painted(scene, `icon-${name}-${colour}-${width}`, size, size, 24, (ctx) => paintIcon(ctx, name, colour, width)));
}

function paintIcon(ctx: Ctx, name: IconName, colour: string, width: number): void {
  const solid = SOLID[name];
  if (solid) path(ctx, solid, colour);
  path(ctx, ICONS[name], null, colour, width);
}

export function coin(scene: Phaser.Scene, x: number, y: number, size: number): Phaser.GameObjects.Image {
  return paintedImage(scene, x, y, painted(scene, 'coin', size, size, 28, (ctx) => {
    dots(ctx, [[14, 14, 13]], 0, 0, 1, YELLOW_DEEP);
    dots(ctx, [[14, 13, 12]], 0, 0, 1, YELLOW);
    bolt(ctx, 14, 5, 16, '#8A5600');
  }));
}

/** A bolt alone, `h` stage px tall, about its middle. */
export function boltImage(scene: Phaser.Scene, x: number, y: number, h: number, fill = YELLOW): Phaser.GameObjects.Image {
  return paintedImage(scene, x, y, painted(scene, `bolt-${fill}`, (h * 74) / 116, h, 74, (ctx) => bolt(ctx, 37, 8, 100, fill, h > 36)));
}

export function balloonImage(scene: Phaser.Scene, x: number, y: number, h: number): Phaser.GameObjects.Image {
  return paintedImage(scene, x, y, painted(scene, 'balloon', (h * 23) / 32, h, 23 * 4, (ctx) => balloon(ctx, 46, 46, 40)));
}

export function splashImage(scene: Phaser.Scene, x: number, y: number, w: number, mood: Mood): Phaser.GameObjects.Image {
  return paintedImage(scene, x, y, painted(scene, `splash-${mood}`, w, (w * SPLASH_BOX.h) / SPLASH_BOX.w, SPLASH_BOX.w, (ctx) => splashCloud(ctx, 0.5, 0.5, 1, mood)));
}

function sky(ctx: Ctx, w: number, h: number, stops: [string, string, string]): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach((c, i) => grad.addColorStop(i / 2, c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

const RIBBON = 'M-40 610C240 520 420 640 700 600S1080 470 1320 520';

/** The menus' sky, in the design's 1280 by 720 units: `home` has the road and the big bolt, `plain` two banks of cloud, `result` a bolt and a hill of cloud for the racer. */
export const SKIES = {
  plain: (ctx: Ctx): void => {
    const rand = mulberry32(5);
    sky(ctx, 1280, 720, ['#58B5FA', '#9BDCFF', '#E4FAFF']);
    cloud(ctx, rand, 794, 40, 190, '#B5E4FD');
    cloud(ctx, rand, 384, 96, 130, '#B5E4FD');
    bank(ctx, rand, 1280, 600, 70, '#C9E9FB', 720);
    bank(ctx, rand, 1280, 656, 60, '#E6F5FE', 720);
  },
  garage: (ctx: Ctx): void => {
    SKIES.plain(ctx);
    const rand = mulberry32(12);
    cloud(ctx, rand, 330, 124, 110, '#B5E4FD');
    cumulus(ctx, rand, 290, 640, 500, 120, '#FFFFFF', 34, 4);
    bank(ctx, rand, 1280, 664, 50, '#E6F5FE', 720);
  },
  result: (ctx: Ctx): void => {
    const rand = mulberry32(21);
    sky(ctx, 1280, 720, ['#58B5FA', '#9BDCFF', '#E4FAFF']);
    cloud(ctx, rand, 497, 262, 126, '#B5E4FD');
    ctx.save();
    ctx.translate(585, 120);
    ctx.rotate((8 * Math.PI) / 180);
    bolt(ctx, 0, -155, 330);
    ctx.restore();
    bank(ctx, rand, 1280, 450, 84, '#C9E9FB', 720);
    cumulus(ctx, rand, 370, 668, 330, 60, '#FFFFFF', 26, 3);
    bank(ctx, rand, 1280, 680, 54, '#FFFFFF', 720);
  },
  home: (ctx: Ctx): void => {
    const rand = mulberry32(9);
    sky(ctx, 1280, 720, ['#1B6FDD', '#5FBCFB', '#DDF6FF']);
    cloud(ctx, rand, 640, 120, 150, '#EAF3FF');
    cloud(ctx, rand, 1090, 330, 170, '#EAF3FF');
    ctx.save();
    ctx.translate(1090, 260);
    ctx.rotate((-6 * Math.PI) / 180);
    bolt(ctx, 5, -144, 350);
    ctx.restore();
    bank(ctx, rand, 1280, 470, 84, '#B5E1FA', 720);
    bank(ctx, rand, 1280, 530, 70, '#D6EFFC', 720);
    path(ctx, `${RIBBON}V600C1080 560 960 690 700 700S240 620 -40 706Z`, '#3F7DEB');
    ctx.save();
    ctx.setLineDash([54, 38]);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 8;
    ctx.stroke(new Path2D('M-40 658C240 572 430 682 700 650S1080 516 1320 560'));
    ctx.restore();
    path(ctx, RIBBON, null, LINE, 24);
    path(ctx, RIBBON, null, '#fff', 14);
    cloud(ctx, rand, 470, 536, 150);
    cloud(ctx, rand, 390, 574, 96);
    bank(ctx, rand, 1280, 690, 52, '#FFFFFF', 720);
  },
} as const;

export function backdrop(scene: Phaser.Scene, name: keyof typeof SKIES = 'plain'): Phaser.GameObjects.Image {
  return paintedImage(scene, 480, 270, painted(scene, `sky-${name}`, 960, 540, 1280, SKIES[name]));
}
