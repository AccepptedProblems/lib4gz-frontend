import Phaser from 'phaser';
import { C } from '../constants';
import { Player, RoomState } from '../engine/room';
import { positionAt, slotPoint } from '../engine/swim';
import { Point } from '../engine/wire';
import { createFish, depthOf, Fish, LABEL_DEPTH } from '../look/fish';
import { LAYER } from '../look/layers';
import { createSea, Sea } from '../look/sea';

const STAGE = C.ui.stage;

interface Shown {
  view: Fish;
  look: string;
  facing: 1 | -1;
}

/**
 * The sea of a room with a fish for every player on the roster, each with the look the roster gives and where its
 * latest swim from the server puts it now (at its slot while it has none). A player's own tap moves nothing: the
 * fish moves when the server's `swim` comes back. Sea units are the server's (`state.sea`), shown on the stage.
 */
export class SeaView {
  private readonly sea: Sea;
  private readonly fish = new Map<string, Shown>();
  private players: readonly Player[] | null = null;
  private me: string | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    this.sea = createSea(scene, C.sea);
    scene.add.existing(this.sea.object);
  }

  /** The fish of player `id`, for specs. */
  fishOf(id: string): Fish | undefined {
    return this.fish.get(id)?.view;
  }

  /**
   * Call every frame: matches the fish to the roster when it changed, then places each at server time `now`. With
   * `motion` false (reduced motion) the sea and the fish's tails and bobbing stand still; the fish still swim.
   */
  frame(state: RoomState, now: number, timeMs: number, motion = true): void {
    if (state.players !== this.players || state.me !== this.me) this.sync(state);
    this.sea.tick(timeMs, motion);
    const sea = state.sea;
    if (sea === null) return;
    const kx = STAGE.w / sea.width;
    const ky = STAGE.h / sea.height;
    for (const p of state.players) {
      const shown = this.fish.get(p.id);
      if (!shown) continue;
      const swim = state.swims[p.id];
      const at = swim ? positionAt(swim, now, sea.speed) : slotPoint(p.slot);
      // A fish faces the way it swims, and keeps that facing once it is there.
      const facing = swim && swim.to.x !== swim.from.x ? (swim.to.x < swim.from.x ? -1 : 1) : shown.facing;
      if (facing !== shown.facing) {
        shown.facing = facing;
        shown.view.setState({ facing });
      }
      shown.view.setPosition(at.x * kx, at.y * ky);
      shown.view.tick(timeMs, motion);
    }
  }

  private sync(state: RoomState): void {
    this.players = state.players;
    this.me = state.me;
    const seen = new Set<string>();
    for (const p of state.players) {
      seen.add(p.id);
      let shown = this.fish.get(p.id);
      if (shown && shown.look !== p.look) {
        shown.view.destroy();
        shown = undefined;
      }
      if (!shown) {
        const view = createFish(this.scene, p.look);
        this.scene.add.existing(view.object);
        this.scene.add.existing(view.label);
        shown = { view, look: p.look, facing: 1 };
        this.fish.set(p.id, shown);
      }
      const mine = p.id === state.me;
      shown.view.setState({ name: p.name, streak: p.streak, facing: shown.facing, edged: mine });
      shown.view.object.setDepth((mine ? LAYER.own : LAYER.fish) + depthOf(p.streak));
      shown.view.label.setDepth(mine ? LAYER.ownLabel : LABEL_DEPTH);
      shown.view.setScale(mine ? C.fish.own : 1);
      const alpha = p.connected ? 1 : C.lobby.awayAlpha;
      shown.view.object.setAlpha(alpha);
      shown.view.label.setAlpha(alpha);
    }
    for (const [id, shown] of this.fish) {
      if (seen.has(id)) continue;
      shown.view.destroy();
      this.fish.delete(id);
    }
  }
}

/**
 * The stage point under a pointer at game-size `x, y`, through `camera` (zoomed by the pixel ratio and centred on
 * the stage, never rotated). Worked out here rather than with `getWorldPoint`, whose matrix a headless game never
 * updates.
 */
export function stagePoint(camera: Phaser.Cameras.Scene2D.Camera, x: number, y: number): Point {
  const ox = camera.width * camera.originX;
  const oy = camera.height * camera.originY;
  return {
    x: (x - camera.x - ox) / camera.zoomX + ox + camera.scrollX,
    y: (y - camera.y - oy) / camera.zoomY + oy + camera.scrollY,
  };
}
