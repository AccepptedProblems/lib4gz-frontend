import Phaser from 'phaser';
import { C } from '../constants';
import { backdrop, label, plate, setupStage } from '../look/ui';
import { WATER } from '../look/sea';
import { createFish, depthOf, Fish, FISH_IDS, fishName } from '../look/fish';
import { SHEET_KEY, SCENE } from './keys';
import { sceneryScreen } from './sheet-scenery';

const UI = C.ui;

/** What a contact sheet screen keeps alive: it is ticked each frame and destroyed with the scene. */
export interface Live {
  tick(timeMs: number, motion: boolean): void;
  destroy(): void;
}

/** Sample names, Vietnamese on purpose: every accent must render. */
const NAMES = ['Ánh', 'Châu', 'Phương', 'Hạnh', 'Thịnh', 'Ơn', 'Dương', 'Khôi'];

/** The true-size columns: a caption and what the fish wears. */
const COLUMNS: { caption: string; streak: number; rainbow?: boolean; slimed?: boolean; facing?: 1 | -1 }[] = [
  { caption: 'Fat 0', streak: 0 },
  { caption: 'Rainbow (fat 0)', streak: 0, rainbow: true, facing: -1 },
  { caption: 'Slime (fat 0)', streak: 0, slimed: true },
];

/** The growth strip: fatness 0, 5 and 10 side by side, every one drawn at this share of its true size. */
const STRIP_SCALE = 1 / 3;
const STRIP_FATNESS = [0, 5, 10];
/** The row whose strip is packed so the fish overlap: the smaller is drawn on top of the bigger. */
const OVERLAP_ROW = 2;

/** The width the fish block takes, as a share of the stage. The true-size pair stands to its right. */
const BLOCK = 0.55;

/** A fish on the scene's display list, label included, at depth `depthOf(streak)`. */
export function put(scene: Phaser.Scene, fish: Fish, streak: number): Fish {
  fish.object.setDepth(depthOf(streak));
  scene.add.existing(fish.object);
  scene.add.existing(fish.label);
  return fish;
}

function fishScreen(scene: Phaser.Scene): Live[] {
  const live: Live[] = [];
  const keep = (fish: Fish): Fish => { live.push(fish); return fish; };
  const width = UI.stage.w * BLOCK;
  const left = 200;
  const gap = 140;
  const stripLeft = left + COLUMNS.length * gap - 20;
  const stripGap = (width - stripLeft - 50) / (STRIP_FATNESS.length - 1);
  const top = 142;
  const rowH = 97;
  const head = { size: UI.font.small, color: UI.colors.onAccent, bold: true };
  COLUMNS.forEach((c, i) => label(scene, left + i * gap, 50, c.caption, { ...head, size: 20 }));
  label(scene, stripLeft + stripGap, 36, 'Growth 0 / 5 / 10', head);
  label(scene, stripLeft + stripGap, 62, `all at ${Math.round(STRIP_SCALE * 100)}% of true size`, { ...head, size: UI.font.small * 0.8 });
  FISH_IDS.forEach((id, row) => {
    const y = top + row * rowH;
    label(scene, 20, y + 12, fishName(id), { size: UI.font.body, originX: 0, color: UI.colors.onAccent, bold: true });
    COLUMNS.forEach((c, i) => {
      const fish = keep(createFish(scene, id));
      fish.setState({ name: NAMES[row], streak: c.streak, rainbow: !!c.rainbow, slimed: !!c.slimed, facing: c.facing ?? 1 });
      fish.setPosition(left + i * gap, y);
      put(scene, fish, c.streak);
    });
    STRIP_FATNESS.forEach((streak, i) => {
      const fish = keep(createFish(scene, id));
      fish.setState({ name: '', streak });
      const spread = row === OVERLAP_ROW ? stripGap * 0.4 : stripGap;
      fish.setPosition(stripLeft + stripGap * (STRIP_FATNESS.length - 1) / 2 + (i - 1) * spread, y);
      fish.setScale(STRIP_SCALE);
      put(scene, fish, streak);
    });
  });

  // One fish at its true size at a streak of 10 beside a plain one, each on its own slot.
  const right = UI.stage.w * BLOCK + 40;
  label(scene, right + 440, 36, 'True size against a slot (150 by 110)', head);
  label(scene, right + 440, 62, 'a plain fish and the streak-10 "Pro"', { ...head, size: UI.font.small * 0.8 });
  const pair: [number, number, string][] = [[right + 140, 0, 'Plain, fat 0'], [right + 530, 10, 'Streak 10, fat 10 (true size)']];
  pair.forEach(([x, streak, caption]) => {
    plate(scene, x - C.fish.box.w / 2, 300 - C.fish.box.h / 2, C.fish.box.w, C.fish.box.h, 0xffffff, 0.16);
    label(scene, x, 442, caption, { size: UI.font.small, color: UI.colors.onAccent });
    const fish = keep(createFish(scene, 'tangerine'));
    fish.setState({ name: 'Ánh', streak });
    fish.setPosition(x, 300);
    put(scene, fish, streak);
  });
  label(scene, right + 340, 490, 'More fish at streak 10, true size', { size: UI.font.small, color: UI.colors.onAccent });
  [['clown', right + 160], ['puffer', right + 530]].forEach(([id, x], i) => {
    const fish = keep(createFish(scene, id as string));
    fish.setState({ name: NAMES[i], streak: 10, rainbow: i === 1 });
    fish.setPosition(x as number, 640);
    put(scene, fish, 10);
  });
  // every fish against the real sea's two ends: the water at the waterline and at the seabed
  const strip = [{ y: 806, color: WATER.surface, caption: 'surface' }, { y: 850, color: WATER.deep, caption: 'seabed' }];
  strip.forEach(row => {
    plate(scene, right - 20, row.y - 22, 640, 44, row.color, 1, 0xffffff); // ends 40 units short of the stage's edge
    label(scene, right - 6, row.y, row.caption, { size: 14, originX: 0, color: UI.colors.onAccent, bold: true });
    FISH_IDS.forEach((id, i) => {
      const fish = keep(createFish(scene, id));
      fish.setState({ name: '', streak: 0 });
      fish.setScale(0.4);
      fish.setPosition(right + 110 + i * 68, row.y - 6);
      put(scene, fish, 0);
    });
  });
  return live;
}

/**
 * The contact sheet: every drawing, so a drawing is judged by its picture. It runs when the
 * game's address carries `?sheet=1` (the fish) or `?sheet=2` (everything else), with no server
 * call, and marks the page ready once everything has been drawn a few times.
 */
export class SheetScene extends Phaser.Scene {
  private live: Live[] = [];
  private frames = 0;
  private startedAt = -1;
  private settleMs = 0;

  constructor() {
    super(SCENE.sheet);
  }

  create(): void {
    setupStage(this);
    backdrop(this).setDepth(-200);
    this.frames = 0;
    this.startedAt = -1;
    const screen = this.registry.get(SHEET_KEY) === 2 ? 2 : 1;
    this.live = screen === 2 ? sceneryScreen(this) : fishScreen(this);
    this.settleMs = screen === 2 ? 1000 : 0;
    const leave = (): void => {
      this.live.forEach(f => f.destroy());
      this.live = [];
      delete document.documentElement.dataset['fisherSheet'];
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, leave);
    this.events.once(Phaser.Scenes.Events.DESTROY, leave);
  }

  override update(time: number): void {
    if (this.startedAt < 0) this.startedAt = time;
    this.live.forEach(f => f.tick(time, true));
    if (++this.frames >= 3 && time - this.startedAt >= this.settleMs) document.documentElement.dataset['fisherSheet'] = 'ready';
  }
}
