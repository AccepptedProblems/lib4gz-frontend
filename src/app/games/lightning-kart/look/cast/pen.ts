export const INK = '#2A1A47';

export type Point = [x: number, y: number, width: number];

export interface Glove {
  g: string;
  gs: string;
  c: string;
  cs: string;
}

export interface Fill {
  s?: string;
  o?: [number, number];
  x?: string;
  lw?: number;
  ink?: string;
  solid?: boolean;
}

export interface PenOptions {
  mode?: 'color' | 'ink';
  extra?: number;
  k?: number;
  tiny?: boolean;
  edge?: string;
  link?: boolean;
}

interface Eye {
  x: number;
  y: number;
  w: number;
  h: number;
  f?: number;
  iris: string[];
  a?: number;
  b?: number;
  c1?: number;
  c2?: number;
  look?: number[];
  t?: number;
  spark?: boolean;
  rim?: string;
  crease?: string;
  lid?: string;
}

export const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Collects a drawing as SVG. The same drawing function runs twice: once with `mode: 'ink'`, which
 * leaves one fat silhouette for the outer line, and once in colour on top of it.
 */
export class Pen {
  readonly color: boolean;
  readonly k: number;
  readonly tiny: boolean;
  m = 0;
  private readonly extra: number;
  private readonly edge: string;
  private readonly link: boolean;
  private readonly base: number;
  private readonly out: string[] = [];
  private n = 0;

  constructor(readonly id: string, { mode = 'color', extra = 0, k = 1, tiny = false, edge = INK, link = true }: PenOptions = {}) {
    this.color = mode === 'color';
    this.extra = extra;
    this.k = k;
    this.tiny = tiny;
    this.edge = edge;
    this.link = link;
    this.base = r1(3.6 * k + extra);
  }

  raw(s: string): void {
    this.out.push(s);
  }

  g(transform: string, fn: () => void): void {
    this.raw(`<g transform="${transform}">`);
    fn();
    this.raw('</g>');
  }

  private shadow(id: string, d: string, w: number): void {
    const sw = w === this.base ? '' : ` stroke-width="${w}"`;
    this.raw(this.link ? `<use href="#${id}"${sw}/>` : `<path d="${d}"${sw}/>`);
  }

  sh(d: string, fill: string, { s, o = [-8, -7], x = '', lw = 3.6, ink = INK, solid = true }: Fill = {}): void {
    const w = r1(lw * this.k), id = `${this.id}-${(this.n++).toString(36)}`;
    if (!this.color) {
      if (solid) this.shadow(id, d, r1(w + this.extra));
      return;
    }
    const line = lw ? ` stroke="${ink}" stroke-width="${w}"` : '';
    if (!s && !x) {
      this.raw(`<path id="${id}" d="${d}" fill="${fill}"${line}/>`);
      return;
    }
    const top = s ? `<use href="#${id}" x="${o[0]}" y="${o[1]}" fill="${fill}"/>` : '';
    this.raw(`<clipPath id="${id}c"><path id="${id}" d="${d}"/></clipPath><use href="#${id}" fill="${s || fill}"/><g clip-path="url(#${id}c)">${top}${x}</g>`);
    if (lw) this.raw(`<use href="#${id}" fill="none"${line}/>`);
  }

  union(ds: string[], fill: string, { lw = 3.6, x = '' }: Pick<Fill, 'lw' | 'x'> = {}): void {
    const w = r1(lw * 2 * this.k + this.extra), ids = ds.map(() => `${this.id}-${(this.n++).toString(36)}`);
    if (!this.color) ds.forEach((d, i) => this.shadow(ids[i], d, w));
    else this.raw(`<g fill="${INK}" stroke="${INK}" stroke-width="${w}">${ds.map((d, i) => `<path id="${ids[i]}" d="${d}"/>`).join('')}</g><g fill="${fill}">${ids.map((id) => `<use href="#${id}"/>`).join('')}</g>${x}`);
  }

  ln(d: string, color = INK, w = 3, { solid = false, fine = false }: { solid?: boolean; fine?: boolean } = {}): void {
    if (fine && this.tiny) return;
    if (!this.color && !solid) return;
    this.raw(`<path d="${d}" fill="none"${this.color ? ` stroke="${color}"` : ''} stroke-width="${r1(w * this.k + (this.color ? 0 : this.extra))}"/>`);
  }

  fl(d: string, fill: string, { fine = false }: { fine?: boolean } = {}): void {
    if (this.color && !(fine && this.tiny)) this.raw(`<path d="${d}" fill="${fill}"/>`);
  }

  el(cx: number, cy: number, rx: number, ry: number, fill: string, { rot = 0, fine = false }: { rot?: number; fine?: boolean } = {}): void {
    if (this.color && !(fine && this.tiny)) this.raw(ell(cx, cy, rx, ry, fill, rot));
  }

  toString(): string {
    return `<g stroke-linejoin="round" stroke-linecap="round"${this.color ? '' : ` fill="${this.edge}" stroke="${this.edge}" stroke-width="${this.base}"`}>${this.out.join('')}</g>`;
  }
}

export const ell = (cx: number, cy: number, rx: number, ry: number, fill: string, rot = 0): string =>
  `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${fill}"${rot ? ` transform="rotate(${rot} ${r1(cx)} ${r1(cy)})"` : ''}/>`;
export const pf = (d: string, fill: string, t?: string): string => `<path d="${d}" fill="${fill}"${t ? ` transform="${t}"` : ''}/>`;
export const ps = (d: string, stroke: string, w: number): string => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
export const oval = (x: number, y: number, a: number, b = a): string => `M${r1(x - a)},${r1(y)}A${a},${b} 0 1 1 ${r1(x + a)},${r1(y)}A${a},${b} 0 1 1 ${r1(x - a)},${r1(y)}Z`;

/** The outline of a limb: a Catmull-Rom curve through `pts`, each offset by half its width on both sides, with round caps. */
export function tube(pts: Point[]): string {
  const at = (i: number): Point => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const line: Point[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < 9; j++) {
      const t = j / 9;
      line.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) as Point);
    }
  }
  line.push(pts[pts.length - 1]);
  const L: string[] = [];
  const R: string[] = [];
  line.forEach(([x, y, w], i) => {
    const p = line[Math.max(0, i - 1)], q = line[Math.min(line.length - 1, i + 1)];
    const m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / m * w / 2, ny = (q[0] - p[0]) / m * w / 2;
    L.push(`${r1(x + nx)},${r1(y + ny)}`);
    R.unshift(`${r1(x - nx)},${r1(y - ny)}`);
  });
  const e = r1(line[line.length - 1][2] / 2), b = r1(line[0][2] / 2);
  return `M${L.join('L')}A${e},${e} 0 0 0 ${R.join('L')}A${b},${b} 0 0 0 ${L[0]}Z`;
}

export function puff(cx: number, cy: number, rx: number, ry: number, n: number, { phase = 0, wob = 0.03, r = 0.56 }: { phase?: number; wob?: number; r?: number } = {}): string {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = phase + (i / n) * Math.PI * 2, m = 1 + wob * Math.sin(i * 2.3 + 1);
    return [cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m];
  });
  let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n], c = r1(Math.hypot(q[0] - p[0], q[1] - p[1]) * r);
    d += `A${c},${c} 0 0 1 ${r1(q[0])},${r1(q[1])}`;
  });
  return d + 'Z';
}

export function eye(p: Pen, { x, y, w, h, f = 1, iris, a = 0.1, b = -0.1, c1 = -1.25, c2 = -1.35, look = [0, 0], t = 8, spark = false, rim = INK, crease, lid }: Eye): void {
  if (!p.color) return;
  if (p.tiny) { w *= 1.12; h *= 1.08; t *= 1.25; }
  const top = `C${r1(-w * 0.8)},${r1(c1 * h)} ${r1(w * 0.6)},${r1(c2 * h)} ${r1(w)},${r1(b * h)}`;
  const d = `M${-w},${r1(a * h)}${top}C${r1(w * 1.02)},${r1(h * 0.7)} ${r1(w * 0.5)},${h} 0,${h}C${r1(-w * 0.55)},${h} ${r1(-w * 1.02)},${r1(h * 0.72)} ${-w},${r1(a * h)}Z`;
  const [dark, mid, light] = iris, lx = look[0] * f, ly = look[1], ix = w * 0.74, iy = h * 0.86;
  const id = `${p.id}-e${p.m++}`;
  let s = `<use href="#${id}w" y="${r1(h * 0.24)}" fill="#FFFFFF"/>`;
  s += ell(lx, ly, ix, iy, dark) + ell(lx, ly + iy * 0.16, ix * 0.82, iy * 0.78, mid);
  s += ell(lx, ly + iy * 0.56, ix * 0.58, iy * 0.34, light);
  s += ell(lx, ly + iy * 0.04, ix * 0.42, iy * 0.46, INK);
  if (spark) {
    const S = (cx: number, cy: number, q: number): string => `<path d="M${r1(cx)},${r1(cy - q)}Q${r1(cx + q * 0.16)},${r1(cy - q * 0.16)} ${r1(cx + q)},${r1(cy)}Q${r1(cx + q * 0.16)},${r1(cy + q * 0.16)} ${r1(cx)},${r1(cy + q)}Q${r1(cx - q * 0.16)},${r1(cy + q * 0.16)} ${r1(cx - q)},${r1(cy)}Q${r1(cx - q * 0.16)},${r1(cy - q * 0.16)} ${r1(cx)},${r1(cy - q)}Z" fill="#FFFFFF"/>`;
    s += S(lx - w * 0.2 * f, ly - h * 0.24, w * 0.56) + ell(lx + w * 0.3 * f, ly + h * 0.44, w * 0.15, w * 0.15, '#FFFFFF');
  } else {
    s += ell(lx - w * 0.24 * f, ly - h * 0.3, w * 0.25, h * 0.22, '#FFFFFF', -14) + (p.tiny ? '' : ell(lx + w * 0.3 * f, ly + h * 0.42, w * 0.12, w * 0.12, '#FFFFFF'));
  }
  p.g(`translate(${x} ${y}) scale(${f} 1)`, () => {
    p.raw(`<clipPath id="${id}"><path id="${id}w" d="${d}"/></clipPath><use href="#${id}w" fill="#C9D3F2"/><g clip-path="url(#${id})">${s}</g>`);
    if (lid) p.raw(`<path d="M${-w},${r1(a * h)}C${r1(-w * 0.8)},${r1(-1.15 * h)} ${r1(w * 0.6)},${r1(-1.25 * h)} ${r1(w)},${r1(b * h)}C${r1(w * 0.6)},${r1(c2 * h)} ${r1(-w * 0.8)},${r1(c1 * h)} ${-w},${r1(a * h)}Z" fill="${lid}" stroke="${crease}" stroke-width="${r1(2.4 * p.k)}"/>`);
    p.raw(`<path d="M${-w - 2},${r1(a * h + 2)}C${r1(-w * 0.86)},${r1(c1 * h - t * 1.2)} ${r1(w * 0.6)},${r1(c2 * h - t * 1.6)} ${r1(w + t)},${r1(b * h - t * 1.1)}L${r1(w + t * 0.1)},${r1(b * h + t * 0.5)}C${r1(w * 0.6)},${r1(c2 * h)} ${r1(-w * 0.8)},${r1(c1 * h)} ${-w},${r1(a * h)}Z" fill="${rim}" stroke="${rim}" stroke-width="1.5"/>`);
    p.ln(`M${r1(w * 0.92)},${r1(h * 0.5)}C${r1(w * 0.7)},${r1(h * 0.92)} ${r1(w * 0.35)},${r1(h * 1.02)} 0,${h}`, rim, 2.4, { fine: true });
    if (crease && !lid) p.ln(`M${r1(-w * 0.55)},${r1(c1 * h * 0.8 - t * 1.6)}C${r1(-w * 0.1)},${r1(c1 * h * 0.92 - t * 2.1)} ${r1(w * 0.4)},${r1(c2 * h * 0.92 - t * 2.1)} ${r1(w * 0.8)},${r1(c2 * h * 0.62 - t * 1.9)}`, crease, 2.4, { fine: true });
  });
}

export function fist(p: Pen, x: number, y: number, rot: number, c: Glove, f = 1): void {
  p.g(`translate(${x} ${y}) rotate(${rot}) scale(${f} 1)`, () => {
    p.sh('M-17,0C-30,10 -31,34 -19,43C-6,51 16,50 25,39C32,27 28,8 17,0Z', c.g, { s: c.gs });
    p.ln('M-7,48C-9,41 -8,36 -6,32', INK, 2.6);
    p.ln('M6,49C5,42 6,37 7,33', INK, 2.6);
    p.sh('M-24,12C-14,4 8,7 13,16C15,25 4,28 -4,26C-12,32 -24,28 -24,12Z', c.g, { lw: 2.8 });
    p.sh('M-21,-13C-8,-18 8,-18 21,-13L23,5C8,11 -8,11 -23,5Z', c.c, { s: c.cs });
  });
}

export function band(x0: number, x1: number, y: number, sag: number, n: number, q: number, bg = '#FFFFFF', col = INK): string {
  const at = (i: number): [number, number] => { const t = i / n; return [r1(x0 + (x1 - x0) * t), r1(y + sag * 4 * t * (1 - t))]; };
  const cell = (from: number, to: number, h0: number, h1: number): string => {
    const a: [number, number][] = [];
    for (let i = from; i <= to; i++) a.push(at(i));
    return `M${a.map(([u, v]) => `${u},${r1(v + h0)}`).join('L')}L${a.reverse().map(([u, v]) => `${u},${r1(v + h1)}`).join('L')}Z`;
  };
  let d = cell(0, n, -1.4, 1.4) + cell(0, n, q * 2 - 1.4, q * 2 + 1.4);
  for (let i = 0; i < n; i++) d += cell(i, i + 1, (i % 2) * q, (i % 2) * q + q);
  return pf(cell(0, n, 0, q * 2), bg) + pf(d, col);
}

export function badge(p: Pen, x: number, y: number, r: number, col: string): void {
  if (!p.color) return;
  p.raw(`<g transform="translate(${x} ${y}) scale(${r1(r / 20)})"><circle r="20" fill="#FFFFFF" stroke="${INK}" stroke-width="3.4"/><path d="M-11,7C-17,6 -16,-3 -10,-3C-10,-11 2,-13 5,-6C12,-8 15,5 9,7Z" fill="${col}"/></g>`);
}

export const bow = (x: number, y: number, rot: number, s = 1): { t: string; d: string } => ({ t: `translate(${x} ${y}) rotate(${rot}) scale(${s})`, d: 'M0,0L-24,-15C-28,-5 -28,5 -24,15Z M0,0L24,-15C28,-5 28,5 24,15Z' });

export const BOLT = 'M6,-26L-18,4L-3,4L-9,26L18,-7L3,-7Z';
