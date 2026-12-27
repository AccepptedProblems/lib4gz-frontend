import Phaser from 'phaser';
import { C } from '../engine/constants';
import { HudState } from '../engine/race';
import { DEPTH } from './depth';
import { Gauge } from './gauge';
import { formatTime, label, plate, RoundButton, roundButton } from './widgets';

const UI = C.ui;
const COLORS = UI.colors;
const CARD = { x: 27, y: 22.5, w: 177, h: 103, pill: { w: 25.5, h: 9, gap: 4.5 } };
const SLIM = { x: 36, y: 18, w: 186, h: 42 };
const BUTTONS = { y: 48, slimY: 39, sound: 850.5, leave: 903 };
const GAUGE = { y: 502.5, slimY: 39 };

export interface HudHooks {
  sound(): void;
  leave(): void;
}

/**
 * The time, the best time and the lap on a card top left, the sound and leave buttons top right
 * and the streak's gauge under the kart. `setSlim` folds all of it into one row at the top, for a
 * question that needs the whole stage. Nothing is timed here.
 */
export class Hud {
  readonly gauge: Gauge;
  private readonly card: Phaser.GameObjects.Container;
  private readonly slim: Phaser.GameObjects.Container;
  private readonly time: Phaser.GameObjects.Text;
  private readonly slimTime: Phaser.GameObjects.Text;
  private readonly lap: Phaser.GameObjects.Text;
  private readonly slimLap: Phaser.GameObjects.Text;
  private readonly pills: Phaser.GameObjects.Graphics;
  private readonly sound: RoundButton;
  private readonly leave: RoundButton;

  constructor(private readonly scene: Phaser.Scene, bestMs: number | undefined, private readonly calm: boolean, on: HudHooks) {
    this.time = label(scene, 18, 28, '', { size: 25, display: true, weight: UI.font.heavy, originX: 0 });
    this.pills = scene.add.graphics();
    this.lap = label(scene, 18 + C.laps * (CARD.pill.w + CARD.pill.gap) + 4, 76, '', { size: 14, originX: 0 });
    this.card = scene.add.container(CARD.x, CARD.y, [
      plate(scene.add.graphics(), 0, 0, CARD.w, CARD.h), this.time,
      label(scene, 18, 53, `Best ${bestMs === undefined ? '–' : formatTime(bestMs)}`, { size: 14, originX: 0 }), this.pills, this.lap,
    ]).setDepth(DEPTH.hud);
    this.slimTime = label(scene, 19, SLIM.h / 2 - 2, '', { size: 17, display: true, weight: UI.font.heavy, originX: 0 });
    this.slimLap = label(scene, SLIM.w - 18, SLIM.h / 2 - 2, '', { size: 14, originX: 1 });
    this.slim = scene.add.container(SLIM.x, SLIM.y, [plate(scene.add.graphics(), 0, 0, SLIM.w, SLIM.h, { r: SLIM.h / 2, lip: UI.button.lip }), this.slimTime, this.slimLap])
      .setDepth(DEPTH.hud).setVisible(false);
    this.sound = roundButton(scene, BUTTONS.sound, BUTTONS.y, 'Sound', 'mute', on.sound).setDepth(DEPTH.hud) as RoundButton;
    this.leave = roundButton(scene, BUTTONS.leave, BUTTONS.y, 'Leave', 'close', on.leave).setDepth(DEPTH.hud) as RoundButton;
    this.gauge = new Gauge(scene, UI.stage.w / 2, GAUGE.y, DEPTH.hud, calm);
  }

  setSlim(slim: boolean): void {
    this.card.setVisible(!slim);
    this.slim.setVisible(slim);
    this.sound.setY(slim ? BUTTONS.slimY : BUTTONS.y);
    this.leave.setY(slim ? BUTTONS.slimY : BUTTONS.y);
    this.gauge.moveTo(slim ? GAUGE.slimY : GAUGE.y);
  }

  setSound(on: boolean): void {
    this.sound.setIcon(on ? 'sound' : 'mute');
  }

  /** `progress` is how far through its lap the kart is, 0 to 1. */
  draw(hud: HudState, progress: number): void {
    const time = formatTime(Math.floor(hud.elapsedMs / 100) * 100);
    this.time.setText(time);
    this.slimTime.setText(time);
    this.lap.setText(`Lap ${hud.lap}`);
    this.slimLap.setText(`Lap ${hud.lap} of ${hud.laps}`);
    const { w, h, gap } = CARD.pill;
    this.pills.clear();
    for (let i = 0; i < hud.laps; i++) {
      const x = 18 + i * (w + gap);
      const done = i + 1 < hud.lap ? 1 : i + 1 === hud.lap ? Phaser.Math.Clamp(progress, 0, 1) : 0;
      this.pills.fillStyle(COLORS.track, 1).fillRoundedRect(x, 76 - h / 2, w, h, h / 2);
      if (done > 0) this.pills.fillStyle(COLORS.ink, 1).fillRoundedRect(x, 76 - h / 2, Math.max(h, w * done), h, h / 2);
    }
  }

  /** The lap's label pops when a lap completes; nothing under reduced motion. */
  lapFlip(): void {
    if (this.calm) return;
    this.lap.setScale(1.4);
    this.scene.tweens.add({ targets: this.lap, scale: 1, duration: UI.fx.lapPopMs, ease: 'Back.easeOut' });
  }
}
