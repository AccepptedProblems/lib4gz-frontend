import Phaser from 'phaser';
import { bridgeOf } from '../bridge';
import { C, cssHex } from '../engine/constants';
import { mulberry32 } from '../engine/seed';
import { characterOf, kartOf } from '../look/catalogue';
import { balloon, bank, bolt, cumulus, LINE, painted, splashCloud } from '../look/scenery';
import { drawings, picture, REAR, rearWidth } from '../look/sprite';
import { SCENE } from './keys';
import { backdrop, button, heading, label, panel, setupStage, stageScale, wrapText } from './widgets';

const UI = C.ui;
const CARD = { y: 102, w: 210.75, h: 318, dx: 225.75, picture: 172.5 };
const PIC = { w: CARD.w - 2 * UI.line, h: CARD.picture };
const [SPARK, CHARGED, LIGHTNING] = C.streak.tiers.map((t) => t.at);

type Paint = (ctx: CanvasRenderingContext2D) => void;

const sky = (ctx: CanvasRenderingContext2D, fill: string): void => {
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 280, 240);
};

/** The rules in the order a race meets them, each picture in 280 by 236 units. */
export const STEPS: { title: string; text: string; paint: Paint }[] = [
  {
    title: 'Slide',
    text: 'Hold left or right. The kart follows the road by itself.',
    paint: (ctx) => {
      sky(ctx, '#C1E7FC');
      bank(ctx, mulberry32(2), 280, 190, 30, '#FFFFFF', 240);
      ctx.fillStyle = ctx.strokeStyle = cssHex(UI.colors.ink);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 6;
      for (const [x, dir] of [[36, -1], [244, 1]]) {
        ctx.beginPath();
        ctx.moveTo(x + 14 * dir, 134);
        ctx.lineTo(x - 14 * dir, 111);
        ctx.lineTo(x - 14 * dir, 157);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    },
  },
  {
    title: 'Hit a balloon',
    text: `Each one carries a question. You have ${C.questionCountdownS} seconds.`,
    paint: (ctx) => {
      sky(ctx, '#C1E7FC');
      bank(ctx, mulberry32(4), 280, 206, 26, '#FFFFFF', 240);
      balloon(ctx, 70, 92, 38);
      balloon(ctx, 210, 92, 38);
      balloon(ctx, 140, 76, 46);
    },
  },
  {
    title: 'Answer right',
    text: 'Splash throws you water and you boost. A wrong answer stops you.',
    paint: (ctx) => {
      sky(ctx, '#C1E7FC');
      [[24, 42, 58], [148, 42, 44], [24, 104, 68], [148, 104, 36]].forEach(([x, y, w], i) => {
        const box = (dy: number, fill: string): void => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(x, y + dy, 112, 43, 15);
          ctx.fill();
        };
        box(5, i ? '#A9D3EE' : '#F29A12');
        box(0, i ? '#FFFFFF' : '#FFD028');
        ctx.fillStyle = cssHex(UI.colors.ink);
        ctx.beginPath();
        ctx.roundRect(x + 17, y + 17, w, 10, 5);
        ctx.fill();
      });
      splashCloud(ctx, 88, 143, 0.72, 'happy');
    },
  },
  {
    title: 'Keep the streak',
    text: `At ${SPARK}, ${CHARGED} and ${LIGHTNING} in a row the storm grows and so does your flame.`,
    paint: (ctx) => {
      sky(ctx, '#262C6E');
      cumulus(ctx, mulberry32(8), 140, 126, 250, 56, '#6C78C9', 26, 3);
      bank(ctx, mulberry32(6), 280, 204, 26, '#3F4C9E', 240);
      bolt(ctx, 70, 96, 72);
      bolt(ctx, 216, 96, 72);
      bolt(ctx, 144, 70, 118);
    },
  },
];

/** The rules on four cards, each with its picture, then Race. */
export class HowToPlayScene extends Phaser.Scene {
  constructor() {
    super(SCENE.howToPlay);
  }

  create(): void {
    setupStage(this);
    backdrop(this);
    const look = bridgeOf(this).data.look;
    heading(this, 'How to play', () => this.scene.start(SCENE.home));
    STEPS.forEach((step, i) => {
      const x = UI.pad + i * CARD.dx;
      panel(this, x, CARD.y, CARD.w, CARD.h);
      const key = painted(this, `step-${i}`, PIC.w, PIC.h, 280, (ctx) => {
        ctx.beginPath();
        ctx.roundRect(0, 0, 280, 280, 29);
        ctx.clip();
        step.paint(ctx);
        ctx.strokeStyle = LINE;
      });
      this.add.image(x + UI.line, CARD.y + UI.line, key).setOrigin(0).setScale(1 / stageScale(this));
      if (i === 0) {
        picture(this, x + CARD.w / 2, CARD.y + 160, rearWidth(100), drawings.rear(characterOf(look.characterId), kartOf(look.kartId)))
          .setOrigin(-REAR.box[0] / REAR.box[2], -REAR.box[1] / REAR.box[3]);
      }
      label(this, x + 20, CARD.y + 200, step.title, { originX: 0, size: 16.5, display: true, weight: UI.font.heavy });
      wrapText(this, x + 20, CARD.y + 215, step.text, CARD.w - 38, { originX: 0, originY: 0, size: 14.5 }).setLineSpacing(1.5);
    });
    label(this, UI.pad, 491, 'Three laps. Your best time goes on the board.', { originX: 0, size: 17, weight: '700' });
    button(this, UI.stage.w - UI.pad, 492, 'Race', () => this.scene.start(SCENE.ready), { primary: true, h: 51, size: 18.5, originX: 1, icon: 'arrow' });
  }
}
