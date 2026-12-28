import Phaser from 'phaser';
import { C, cssHex } from '../engine/constants';
import { nextTierAt } from '../engine/streak';
import { boltImage } from '../look/scenery';
import { label, plate } from './widgets';

const UI = C.ui;
const G = UI.streak.gauge;
const FULL = C.streak.tiers[C.streak.tiers.length - 1].at;
const LIT = cssHex(UI.colors.gold);
const UNLIT = cssHex(UI.colors.track);

/** What the gauge says beside its bolts for a streak of `count`. */
export function streakLine(count: number, broken: boolean): string {
  if (count === 0) return broken ? 'Streak starts again' : 'Start a streak';
  const next = nextTierAt(count);
  return next ? `${next.at - count} more: ${UI.streak.tiers[next.name].name}` : `Lightning streak ×${count}`;
}

/** The streak under the kart: one bolt per right answer in a row, up to Lightning, and what comes next. Its middle is at `x`, `y`. */
export class Gauge {
  private readonly box: Phaser.GameObjects.Container;
  private readonly lit: Phaser.GameObjects.Image[];
  private readonly line: Phaser.GameObjects.Text;
  private shown = '';

  constructor(private readonly scene: Phaser.Scene, x: number, y: number, depth: number, private readonly calm: boolean) {
    const at = (i: number): number => (i - (FULL - 1) / 2) * G.dx;
    const unlit = Array.from({ length: FULL }, (_, i) => boltImage(scene, at(i), -2, G.bolt, UNLIT));
    this.lit = Array.from({ length: FULL }, (_, i) => boltImage(scene, at(i), -2, G.bolt, LIT).setVisible(false));
    this.line = label(scene, 0, -2, '', { originX: 0, size: UI.font.body });
    this.box = scene.add.container(x, y, [plate(scene.add.graphics(), -G.w / 2, -G.h / 2, G.w, G.h, { r: G.h / 2, lip: UI.button.lip }), ...unlit, ...this.lit, this.line]).setDepth(depth);
    this.show(0, false);
  }

  get text(): string {
    return this.line.text;
  }

  moveTo(y: number): void {
    this.box.setY(y);
  }

  show(count: number, broken: boolean): void {
    const text = streakLine(count, broken);
    const key = `${count} ${text}`;
    if (key === this.shown) return;
    this.shown = key;
    this.line.setText(text);
    const boltsW = FULL * G.dx;
    const left = -(boltsW + 10 + this.line.width) / 2;
    const bolts = this.box.list.slice(1, 1 + 2 * FULL) as Phaser.GameObjects.Image[];
    bolts.forEach((bolt, i) => bolt.setX(left + ((i % FULL) + 0.5) * G.dx));
    this.line.setX(left + boltsW + 10);
    this.lit.forEach((bolt, i) => {
      const on = i < count;
      if (on && !bolt.visible && !this.calm) {
        const scale = bolt.scale;
        bolt.setScale(scale * 1.8);
        this.scene.tweens.add({ targets: bolt, scale, duration: UI.fx.lapPopMs, ease: 'Back.easeOut' });
      }
      bolt.setVisible(on);
    });
  }
}
