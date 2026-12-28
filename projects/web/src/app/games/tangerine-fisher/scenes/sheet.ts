import Phaser from 'phaser';
import { C } from '../constants';
import { label, setupStage } from '../look/ui';
import { LAYER } from '../look/layers';
import { createSea, WATER } from '../look/sea';
import { createFish, depthOf, Fish, FISH_IDS, fishName, FishState, TURN } from '../look/fish';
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

/** A fish on the scene's display list, label included, at depth `depthOf(streak)`. */
export function put(scene: Phaser.Scene, fish: Fish, streak: number): Fish {
  fish.object.setDepth(depthOf(streak));
  scene.add.existing(fish.object);
  scene.add.existing(fish.label);
  return fish;
}

type Keep = (fish: Fish) => Fish;

/** The eight fish at true size at each of their three sizes. */
function looksScreen(scene: Phaser.Scene, keep: Keep): void {
  FISH_IDS.forEach((id, i) => {
    const x = (i % 2) * 800;
    const y = 118 + Math.floor(i / 2) * 218;
    label(scene, x + 20, y - 82, fishName(id), { size: UI.font.body, originX: 0, color: UI.colors.text });
    [[120, 0], [335, 3], [630, 6]].forEach(([dx, streak]) => {
      const fish = keep(createFish(scene, id));
      fish.setState({ name: NAMES[i], streak });
      fish.setPosition(x + dx, y);
      put(scene, fish, streak);
    });
  });
}

/** Each fish inked, as a rainbow and as the player's own, then one fish's turn, pose by pose. */
function statesScreen(scene: Phaser.Scene, keep: Keep): Live[] {
  const states: Partial<FishState>[] = [{ slimed: true }, { slimed: true, streak: 6 }, { rainbow: true, streak: 3 }, { edged: true, streak: 3 }];
  FISH_IDS.forEach((id, col) => states.forEach((state, row) => {
    const fish = keep(createFish(scene, id));
    fish.setState({ name: NAMES[col], ...state });
    fish.setPosition(105 + col * 198, 95 + row * 185);
    fish.setScale(state.streak === 6 ? 0.75 : 1);
    put(scene, fish, state.streak ?? 0);
  }));
  return Array.from({ length: TURN.length + 2 }, (_, pose) => {
    const fish = createFish(scene, 'koi');
    fish.setState({ name: '', streak: 3 });
    fish.setPosition(140 + pose * 260, 805);
    fish.tick(0, true);
    if (pose) fish.setState({ facing: -1 });
    fish.tick((pose * 1000) / C.fish.posesPerSecond, true);
    put(scene, fish, 3);
    return { tick: () => undefined, destroy: () => fish.destroy() };
  });
}

/** Thirty fish where a full class swims, the player's own over the rest. */
function crowdScreen(scene: Phaser.Scene, keep: Keep): Live[] {
  const sea = createSea(scene, C.sea);
  scene.add.existing(sea.object);
  for (let i = 0; i < 30; i++) {
    const mine = i === 13;
    const streak = i % 7 === 0 ? 6 : i % 3 === 0 ? 3 : 0;
    const fish = keep(createFish(scene, FISH_IDS[i % 8]));
    fish.setState({ name: `${NAMES[i % 8]} ${i + 1}`, streak, edged: mine, facing: i % 2 ? -1 : 1 });
    fish.setPosition(150 + (i % 6) * 262 + (Math.floor(i / 6) % 2) * 60, 330 + Math.floor(i / 6) * 108);
    put(scene, fish, streak);
    if (mine) { fish.object.setDepth(LAYER.own); fish.label.setDepth(LAYER.ownLabel); }
  }
  return [sea];
}

function fishScreen(scene: Phaser.Scene, screen: number): Live[] {
  const live: Live[] = [];
  const keep: Keep = fish => { live.push(fish); return fish; };
  if (screen === 1) looksScreen(scene, keep);
  else live.push(...(screen === 3 ? statesScreen : crowdScreen)(scene, keep));
  return live;
}

/**
 * The contact sheet: every drawing, so a drawing is judged by its picture. It runs when the
 * game's address carries `?sheet=1` (the fish), `3` (their states), `4` (thirty of them) or `2` (everything else), with no server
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
    this.frames = 0;
    this.startedAt = -1;
    const screen = Number(this.registry.get(SHEET_KEY));
    if (screen !== 2) this.add.rectangle(0, 0, UI.stage.w, UI.stage.h, WATER.deep).setOrigin(0).setDepth(-150);
    this.live = screen === 2 ? sceneryScreen(this) : fishScreen(this, screen);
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
