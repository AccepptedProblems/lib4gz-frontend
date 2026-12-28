import Phaser from 'phaser';
import { C, cssHex } from '../engine/constants';
import { DEPTH } from './depth';
import { fit, label, plate, wrapText } from './widgets';

const UI = C.ui;
const FX = UI.fx;
const W = UI.stage.w;
const LINE = cssHex(UI.colors.line);
/** The shout's scale at the end of its tween. */
const SHOUT_GROWN = 1.06;
const WRONG = { y: 25.5, w: 480, pad: 24 };

/**
 * The race's feedback: the countdown, the streaks of speed while a boost runs, the shout, the
 * card after a wrong answer and the kart's lurch on a boost. Built only when the view draws.
 * `calm` drops the lurch, the shout's tween and the streaks' flicker; everything else stays.
 */
export class RaceFx {
  /** Tweened screen offsets the scene adds to the kart's place. */
  readonly jolt = { lurch: 0 };
  private readonly streaks: Phaser.GameObjects.Graphics;
  private readonly count: Phaser.GameObjects.Text;
  private boosting = false;
  private flick = -1;
  private shown: { box: Phaser.GameObjects.Container; word: string } | null = null;
  private wrongCard: { box: Phaser.GameObjects.Container; untilMs: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly calm: boolean) {
    this.streaks = scene.add.graphics().setDepth(DEPTH.lines).setAlpha(0);
    this.count = label(scene, W / 2, 150, '3', { size: 110, display: true, weight: '900', color: UI.colors.onDark }).setStroke(LINE, 20).setPadding(12).setDepth(DEPTH.shout);
  }

  /** 3, 2, 1, Go!, a second each; `onGo` runs as Go! shows, and the word then fades out. */
  countdown(onGo: () => void): void {
    const steps = ['3', '2', '1', 'Go!'];
    let i = 0;
    const show = (text: string): void => {
      this.count.setText(text).setVisible(true).setColor(i === steps.length - 1 ? UI.colors.shout : UI.colors.onDark);
      if (this.calm) return;
      this.count.setScale(1.35);
      this.scene.tweens.add({ targets: this.count, scale: 1, duration: FX.lapPopMs, ease: 'Back.easeOut' });
    };
    show(steps[0]);
    this.scene.time.addEvent({
      delay: 1000,
      repeat: steps.length - 2,
      callback: () => {
        show(steps[++i]);
        if (i < steps.length - 1) return;
        onGo();
        this.scene.tweens.add({ targets: this.count, alpha: 0, duration: 400, delay: 400, onComplete: () => this.count.setVisible(false) });
      },
    });
  }

  /** The streaks fade in while a boost runs and out when it ends; a call that changes nothing is ignored. */
  setBoosting(on: boolean): void {
    if (on === this.boosting) return;
    this.boosting = on;
    if (on) this.drawStreaks(0);
    this.scene.tweens.killTweensOf(this.streaks);
    this.scene.tweens.add({ targets: this.streaks, alpha: on ? FX.speedLineAlpha : 0, duration: FX.speedFadeMs });
  }

  /** Per racing frame: the streaks flicker, and the wrong answer's card goes when its time is up. */
  tick(nowMs: number): void {
    const flick = Math.floor(nowMs / 70);
    if (this.boosting && !this.calm && flick !== this.flick) this.drawStreaks(this.flick = flick);
    if (this.wrongCard && nowMs >= this.wrongCard.untilMs) this.clearWrong();
  }

  /** White wedges from the stage's edges toward the kart, never near its middle. */
  private drawStreaks(seed: number): void {
    const g = this.streaks.clear().fillStyle(UI.colors.white, 1);
    const cy = 262;
    const far = 760;
    const n = FX.speedLines;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI + 0.05 + ((seed * 7) % 5) * 0.012;
      const near = 325 + ((k * 37 + seed * 53) % 100);
      const q = 0.006 + (((k * 13 + seed) % 7) * 0.0022);
      const at = (angle: number, r: number): [number, number] => [W / 2 + Math.cos(angle) * r, cy + Math.sin(angle) * r * 0.72];
      g.fillTriangle(...at(a - q, far), ...at(a, near), ...at(a + q, far));
    }
  }

  /** A word at the top of the stage with a line under it, that grows and fades; it just sits for a moment under reduced motion. A new one takes the place of the last. */
  shout(word: string, line = '', color: string = UI.colors.shout): void {
    this.clearShout();
    const text = label(this.scene, 0, 0, word, { size: FX.shoutSize, display: true, weight: '900', color }).setStroke(LINE, FX.shoutStroke).setPadding(6);
    const under = label(this.scene, 0, FX.shoutSize * 0.86, line, { size: 20, color: UI.colors.onDark }).setStroke(LINE, 6).setPadding(4);
    const box = this.scene.add.container(W / 2, FX.shoutY, [text, under]).setDepth(DEPTH.shout);
    const mine = this.shown = { box, word };
    const gone = (): void => {
      if (this.shown === mine) this.shown = null;
      box.destroy();
    };
    if (this.calm) {
      this.scene.time.delayedCall(FX.shoutMs, gone);
      return;
    }
    box.setScale(0.6);
    this.scene.tweens.add({ targets: box, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: box, scale: SHOUT_GROWN, alpha: 0, delay: FX.shoutMs - 300, duration: 300, onComplete: gone });
  }

  /** Takes the word off, for a question that needs its place. */
  clearShout(): void {
    this.shown?.box.destroy();
    this.shown = null;
  }

  /** The word showing now, or null. */
  get shouting(): string | null {
    return this.shown?.word ?? null;
  }

  /** "Not this one" with the answer given, whole, or "Time is up"; it stays `fx.wrongMs` on race time. */
  wrong(answer: string | null, nowMs: number): void {
    this.clearWrong();
    const { y, w, pad } = WRONG;
    const room = w - 2 * pad;
    const parts = [label(this.scene, W / 2, y + 18, answer === null ? 'Time is up' : 'Not this one', { size: 25, display: true, weight: UI.font.heavy, color: UI.colors.danger, originY: 0 })];
    let bottom = parts[0].y + parts[0].height + 3;
    if (answer !== null) {
      const text = fit(wrapText(this.scene, W / 2, bottom, answer.replace(/\s+/g, ' '), room, { originY: 0 }), [19.5, 16.5, 14.5], 5);
      parts.push(text);
      bottom += text.height + 4;
    }
    const note = label(this.scene, W / 2, bottom, 'You will see the right answer at the finish.', { size: 14, color: UI.colors.muted, originY: 0 });
    parts.push(note);
    const box = this.scene.add.container(0, 0, [plate(this.scene.add.graphics(), (W - w) / 2, y, w, bottom + note.height + 17 - y, { r: 27 }), ...parts]).setDepth(DEPTH.shout - 1);
    this.wrongCard = { box, untilMs: nowMs + FX.wrongMs };
  }

  clearWrong(): void {
    this.wrongCard?.box.destroy();
    this.wrongCard = null;
  }

  /** The kart jumps forward on a boost. */
  lurch(): void {
    if (this.calm) return;
    this.jolt.lurch = FX.boostLurchPx;
    this.scene.tweens.add({ targets: this.jolt, lurch: 0, duration: FX.boostMs, ease: 'Cubic.easeOut' });
  }
}

