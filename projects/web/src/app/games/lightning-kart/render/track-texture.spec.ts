import Phaser from 'phaser';
import { C } from '../engine/constants';
import { Track, Vec, worldAt } from '../track/geometry';
import { LAP } from '../track/lap';
import { TEST_TRACK } from '../track/test-track';
import { buildTrack, TrackDef } from '../track/track-def';
import { createTrackTexture, kerbBlock, laneDashes, TrackTexture } from './track-texture';

const ROAD = C.ui.road;
const HALF = C.world.roadWidth / 2;
type Rgb = number[];
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const dist = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ASPHALT = rgb(ROAD.road);
const GROUND = rgb(ROAD.ground);
const LANE = rgb(ROAD.lane.line);
const KERB = ROAD.kerb.map(rgb);

/** The texture drawn in one go on its own canvas, through a stand-in for the scene's texture manager; no game needed. */
function draw(def: TrackDef): { track: Track; checkpoints: number[]; at: (p: Vec) => Rgb } {
  const built = buildTrack(def);
  let canvas: HTMLCanvasElement | null = null;
  const textures = { exists: () => false, addCanvas: (_key: string, c: HTMLCanvasElement) => { canvas = c; return null; } };
  const t: TrackTexture = createTrackTexture({ textures } as unknown as Phaser.Scene, 'track-spec', built);
  const px = canvas!.getContext('2d')!.getImageData(0, 0, t.width, t.height).data;
  Phaser.Display.Canvas.CanvasPool.remove(canvas!);
  const at = (p: Vec): Rgb => {
    const i = (Math.floor((p.y - t.originY) * t.scale) * t.width + Math.floor((p.x - t.originX) * t.scale)) * 4;
    return [px[i], px[i + 1], px[i + 2]];
  };
  return { track: built.track, checkpoints: built.checkpoints, at };
}

/**
 * The road as drawn, read from the texture's pixels at every kerb block and every dash round
 * both tracks: plain road with dashes between the lanes, a kerb in alternating blocks along both
 * edges, and flat cloud just outside it.
 */
describe('track texture', () => {
  for (const [name, def] of [['lap', LAP], ['test track', TEST_TRACK]] as const) {
    it(`draws the road, its dashes, both kerbs and the clouds beside them all the way round the ${name}`, () => {
      const { track, checkpoints, at } = draw(def);
      const clear = (d: number): boolean => [0, track.length, ...checkpoints].every(m => Math.abs(d - m) > 4);
      const wrong: string[] = [];
      const check = (what: string, d: number, offset: number, colour: Rgb, within: number): void => {
        const seen = at(worldAt(track, d, offset));
        if (dist(seen, colour) > within) wrong.push(`${what} at ${d.toFixed(1)}, ${offset.toFixed(2)}: ${seen}`);
      };

      const block = kerbBlock(track.length);
      const blocks = track.length / block;
      expect(blocks).toBeCloseTo(Math.round(blocks), 6);
      expect(Math.round(blocks) % 2).withContext('the two colours meet at the start line').toBe(0);
      for (let i = 0; i < Math.round(blocks); i++) {
        const d = (i + 0.5) * block;
        for (const side of [-1, 1]) {
          check('kerb', d, side * (HALF + ROAD.kerbW / 2), KERB[i & 1], 30);
          check('cloud', d, side * (HALF + ROAD.wallW + 1.5), GROUND, 6);
          if (clear(d)) check('road by the kerb', d, side * (HALF - 1), ASPHALT, 6);
        }
      }

      const { period, dash } = laneDashes(track.length);
      expect(track.length / period).toBeCloseTo(Math.round(track.length / period), 6);
      const lane = C.world.roadWidth / C.world.lanes;
      for (let i = 0; i < Math.round(track.length / period); i++) {
        for (let k = 1; k < C.world.lanes; k++) {
          const offset = k * lane - HALF;
          if (clear(i * period + dash / 2)) check('dash', i * period + dash / 2, offset, LANE, 60);
          if (clear(i * period + (dash + period) / 2)) check('gap', i * period + (dash + period) / 2, offset, ASPHALT, 6);
          if (clear(i * period + dash / 2)) check('beside a dash', i * period + dash / 2, offset + lane / 2, ASPHALT, 6);
        }
      }
      expect(wrong).toEqual([]);
    });
  }
});
