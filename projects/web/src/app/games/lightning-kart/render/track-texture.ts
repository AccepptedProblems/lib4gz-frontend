import Phaser from 'phaser';
import { C, cssHex } from '../engine/constants';
import { mulberry32 } from '../engine/seed';
import { dropPixels } from '../look/canvas';
import { bounds, pointAt, tangentAt, Track, Vec } from '../track/geometry';
import { BuiltTrack } from '../track/track-def';

/** A top-down texture of the track in Phaser's texture manager and how world units map onto it. */
export interface TrackTexture {
  key: string;
  /** Texture pixels per world unit. */
  scale: number;
  /** World coordinates of the texture's top-left pixel. */
  originX: number;
  originY: number;
  width: number;
  height: number;
  /** World units the whole texture covers. */
  worldW: number;
  worldH: number;
}

const ROAD = C.ui.road;
const W = C.world;

/** The unit normal to the right at centreline point `i`, across the chord between its neighbours: every edge offset runs along it. */
export function edgeNormal(pts: Vec[], i: number): Vec {
  const n = pts.length;
  const a = pts[(i - 1 + n) % n];
  const c = pts[(i + 1) % n];
  const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
  return { x: -(c.y - a.y) / len, y: (c.x - a.x) / len };
}

/** The kerb and the ink line outside it, each as the insets in from the road edge it spans (negative is outside the road). */
export const EDGE_BANDS = {
  kerb: [-ROAD.kerbW, 0],
  wall: [-ROAD.wallW, -ROAD.kerbW],
} as const;

/** `span` world units stretched so that a whole number of them closes the lap. */
export function evenly(length: number, span: number): number {
  return length / Math.max(1, Math.round(length / span));
}

/** The length of one kerb block along the lap: an even number of them goes round, so the two colours meet at the start line. */
export function kerbBlock(length: number): number {
  return evenly(length, 2 * ROAD.kerbL) / 2;
}

/** The lane dashes: each `dash` long from the start of its `period`, at the same distances in every lane. */
export function laneDashes(length: number): { period: number; dash: number } {
  const { dash, gap } = ROAD.lane;
  const period = evenly(length, dash + gap);
  return { period, dash: (period * dash) / (dash + gap) };
}

/** The start line's checker across a road `width` wide: `cols` cells near `startCell` that span it exactly, so it never paints over the wall; cell (row, col) takes `startLine[(row + col) & 1]`. */
export function startChecker(width: number): { cols: number; cell: number } {
  const cols = Math.round(width / ROAD.startCell);
  return { cols, cell: width / cols };
}

function pow2(n: number): number {
  return 2 ** Math.ceil(Math.log2(n));
}

/**
 * Where a track's texture starts in the world and its size in px: the track's bounds plus
 * `texMargin` and a road width on every side, at `texScale`, padded right and down to a
 * power of two, so Phaser generates mipmaps on every upload and the far road is sampled
 * through them (the mode 7 view asks for the mipmap filter).
 */
export function textureSize(track: Track): { originX: number; originY: number; width: number; height: number } {
  const b = bounds(track);
  const m = W.texMargin + W.roadWidth;
  return {
    originX: b.minX - m,
    originY: b.minY - m,
    width: pow2(Math.ceil((b.maxX - b.minX + 2 * m) * W.texScale)),
    height: pow2(Math.ceil((b.maxY - b.minY + 2 * m) * W.texScale)),
  };
}

/**
 * Rasterises a track once per game under `key`, so one key per track: a texture already
 * under `key` is kept as it is. All of `trackTexturePasses` in one go; the Debug scene and a
 * race started without the Ready scene's loading use it.
 */
export function createTrackTexture(scene: Phaser.Scene, key: string, built: BuiltTrack): TrackTexture {
  const { texture, passes } = trackTexturePasses(scene, key, built);
  passes.forEach((pass) => pass());
  return texture;
}

/**
 * The track's texture and the passes that draw it, to run in order: the sea of cloud with its
 * puffs, flat again beside the road, the ink line and the kerb outside both road edges, the road,
 * the lane dashes, the start line checker and a thin line at each checkpoint, then the upload.
 * Drawn in world units through a canvas transform onto a
 * power-of-two canvas from Phaser's canvas pool, taken in the first pass (so a canvas the
 * browser refuses throws there), which joins the texture manager under `key` only in the
 * last pass, its one upload: passes left unrun leave nothing under `key`. The texture's
 * destroy gives the canvas back to the pool, shrunk to 1 px; `release` does so for a build
 * left unfinished and does nothing after the upload. The upload drops the copy of every
 * pixel that Phaser's `CanvasTexture` takes when it is made: only its `getPixel`,
 * `getPixels` and `update` read it, and nothing calls them on this texture (a lost WebGL
 * context is restored from the canvas). The Ready scene runs one pass per frame
 * (`scenes/loading.ts`). No passes when `key` already has a texture.
 */
export function trackTexturePasses(scene: Phaser.Scene, key: string, built: BuiltTrack): { texture: TrackTexture; passes: (() => void)[]; release: () => void } {
  const { track, checkpoints } = built;
  const scale = W.texScale;
  const { originX, originY, width, height } = textureSize(track);
  const worldW = width / scale;
  const worldH = height / scale;
  const texture = { key, scale, originX, originY, width, height, worldW, worldH };
  if (scene.textures.exists(key)) return { texture, passes: [], release: () => {} };
  let canvas: HTMLCanvasElement | null = null;
  let ctx!: CanvasRenderingContext2D;
  let uploaded = false;
  const release = (): void => {
    if (canvas && !uploaded) Phaser.Display.Canvas.CanvasPool.remove(canvas);
    canvas = null;
  };

  const ground = (): void => {
    canvas = Phaser.Display.Canvas.CanvasPool.create(scene.textures, width, height, Phaser.CANVAS, true);
    const context = canvas.getContext('2d', { willReadFrequently: true }); // as `CanvasTexture` asks for it
    if (!context) throw new Error('could not create the track texture');
    ctx = context;
    ctx.setTransform(scale, 0, 0, scale, -originX * scale, -originY * scale);
    ctx.fillStyle = cssHex(ROAD.ground);
    ctx.fillRect(originX, originY, worldW, worldH);
    const rand = mulberry32(7);
    const cell = 13;
    const puffs: [number, number, number][] = [];
    for (let gx = originX; gx < originX + worldW; gx += cell) {
      for (let gy = originY; gy < originY + worldH; gy += cell) puffs.push([gx + rand() * cell, gy + rand() * cell, 3 + rand() * 4.5]);
    }
    ROAD.puff.forEach((colour, lit) => {
      ctx.fillStyle = cssHex(colour);
      ctx.beginPath();
      for (const [x, y, r] of puffs) {
        const k = lit ? 0.86 : 1;
        ctx.moveTo(x - lit * r * 0.12 + r * k, y - lit * r * 0.12);
        ctx.arc(x - lit * r * 0.12, y - lit * r * 0.12, r * k, 0, 2 * Math.PI);
      }
      ctx.fill();
    });
  };

  // edges: a point each side of every centreline point
  const pts = track.line.points;
  const n = pts.length;
  const edge = (i: number, offset: number): { x: number; y: number } => {
    const nrm = edgeNormal(pts, i);
    return { x: pts[i].x + nrm.x * offset, y: pts[i].y + nrm.y * offset };
  };
  // One point past the end on both sides, so the band covers the last segment into the line too.
  const ribbon = (half: (i: number) => number): void => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = edge(i % n, -half(i % n));
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (let i = n; i >= 0; i--) {
      const p = edge(i % n, half(i % n));
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  };

  // Under the kerb and its line, both a filled ribbon wider than the one after it.
  const edges = (): void => {
    const under: [number, number][] = [[ROAD.wallW + ROAD.clear, ROAD.ground], [ROAD.wallW, ROAD.wall], [ROAD.kerbW, ROAD.kerb[1]]];
    for (const [out, colour] of under) {
      ribbon((i) => pts[i].width / 2 + out);
      ctx.fillStyle = cssHex(colour);
      ctx.fill();
    }
  };

  /** A line along the lap from distance `from` to `to`, `side * (half the road - inset)` or a fixed offset from the centreline. */
  const along = (from: number, to: number, offset: (half: number) => number): void => {
    const steps = Math.max(1, Math.ceil((to - from) / 1.5));
    for (let i = 0; i <= steps; i++) {
      const d = from + ((to - from) * i) / steps;
      const at = pointAt(track, d);
      const t = tangentAt(track, d);
      const o = offset(pts[0].width / 2);
      if (i === 0) ctx.moveTo(at.x - t.y * o, at.y + t.x * o); else ctx.lineTo(at.x - t.y * o, at.y + t.x * o);
    }
  };

  const kerbs = (): void => {
    const block = kerbBlock(track.length);
    ctx.lineCap = 'butt';
    ctx.lineWidth = ROAD.kerbW;
    ctx.strokeStyle = cssHex(ROAD.kerb[0]);
    ctx.beginPath();
    for (let d = 0; d < track.length - block / 2; d += 2 * block) {
      for (const side of [-1, 1]) along(d, d + block, (half) => side * (half + ROAD.kerbW / 2));
    }
    ctx.stroke();
  };

  const road = (): void => {
    ribbon((i) => pts[i].width / 2);
    ctx.fillStyle = cssHex(ROAD.road);
    ctx.fill();
  };

  const laneLines = (): void => {
    const { period, dash } = laneDashes(track.length);
    ctx.strokeStyle = cssHex(ROAD.lane.line);
    ctx.lineWidth = ROAD.lane.lineW;
    ctx.beginPath();
    for (let d = 0; d < track.length - period / 2; d += period) {
      for (let k = 1; k < W.lanes; k++) along(d, d + dash, (half) => (2 * k / W.lanes - 1) * half);
    }
    ctx.stroke();
  };

  // across the road at a distance: the start line checker and the checkpoint marks
  const across = (d: number, draw: (half: number) => void): void => {
    const p = pointAt(track, d);
    const t = tangentAt(track, d);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(t.y, t.x));
    draw(pts[0].width / 2);
    ctx.restore();
  };
  const marks = (): void => {
    across(0, (half) => {
      const { cols, cell: cellSize } = startChecker(2 * half);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < cols; col++) {
          ctx.fillStyle = cssHex(ROAD.startLine[(row + col) & 1]);
          ctx.fillRect(-cellSize + row * cellSize, -half + col * cellSize, cellSize, cellSize);
        }
      }
    });
    for (const d of checkpoints) {
      across(d, (half) => {
        ctx.fillStyle = cssHex(ROAD.checkpoint);
        ctx.fillRect(-ROAD.markW / 2, -half, ROAD.markW, 2 * half);
      });
    }
  };

  // the one upload, with mipmaps, then the pixel copy dropped
  const upload = (): void => {
    const added = scene.textures.addCanvas(key, canvas!);
    uploaded = true;
    if (added) dropPixels(added);
  };

  return { texture, passes: [ground, edges, kerbs, road, laneLines, marks, upload], release };
}
