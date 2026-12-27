import { C } from '../engine/constants';
import { Tier } from '../engine/streak';
import { Mode7View } from '../render/mode7';
import { Props } from '../render/props';
import { RoadOverlay } from '../render/road-overlay';
import { Skyline } from '../render/skyline';

const UI = C.ui;
type Mood = keyof typeof UI.weather;

interface Look { sky: [number, number, number]; cloud: number; dim: number; bolts: number }

function blend(a: number, b: number, t: number): number {
  const at = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t) << shift;
  return at(16) | at(8) | at(0);
}

/** The sky over the road follows the streak: clear, then darker at Charged, a storm at Lightning. It turns over `C.ui.weatherMs`. */
export class RaceWeather {
  private mood: Mood = 'clear';
  private from: Look = UI.weather.clear;
  private now: Look = UI.weather.clear;
  private left = 0;

  constructor(private readonly world: { view: Mode7View; skyline: Skyline; props: Props; overlay: RoadOverlay }) {
    this.apply();
  }

  /** Per frame, `dtMs` after the last. */
  tick(tier: Tier | null, dtMs: number): void {
    const mood = tier ? UI.streak.tiers[tier].weather : 'clear';
    if (mood !== this.mood) {
      this.mood = mood;
      this.from = this.now;
      this.left = UI.weatherMs;
    }
    if (this.left <= 0) return;
    this.left = Math.max(0, this.left - dtMs);
    const to = UI.weather[mood];
    const t = 1 - this.left / UI.weatherMs;
    const line = (a: number, b: number): number => a + (b - a) * t;
    this.now = {
      sky: [0, 1, 2].map((i) => blend(this.from.sky[i], to.sky[i], t)) as Look['sky'],
      cloud: blend(this.from.cloud, to.cloud, t), dim: line(this.from.dim, to.dim), bolts: line(this.from.bolts, to.bolts),
    };
    this.apply();
  }

  private apply(): void {
    const { view, skyline, props, overlay } = this.world;
    view.setWeather(this.now);
    skyline.setWeather(this.now.cloud, this.now.bolts);
    props.setWeather(this.now.cloud);
    overlay.dim = this.now.dim;
  }
}
