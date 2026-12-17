import Phaser from 'phaser';
import { Bridge, BRIDGE_KEY, GameData } from '../bridge';
import { C } from '../constants';
import { Device, DEVICE_KEY } from '../device';
import { FakeNet, FakeTime } from '../engine/fakes';
import { After } from '../engine/socket';
import { SCENES } from '../scenes/index';
import { Fx, Sound, SOUND_KEY } from '../sound';
import { BROKEN_NOTICE_CLASS, catchSteps } from '../scenes/guard';
import { attachVisits, Visits } from '../visit';
import { fakeBridge, fakeCalls } from './fakes';

/** For specs only: the engine's fake network and clock behind the game's visits, with what a visit leaves behind counted. */
export interface FakeLive {
  time: FakeTime;
  net: FakeNet;
  visits: Visits;
  /** Timers the visits set (the connection's and their own) that have neither run nor been cancelled. */
  timers(): number;
  /** Visibility listeners still attached. */
  listeners(): number;
  /** The tab becomes visible. */
  show(): void;
}

export function fakeLive(): FakeLive {
  const time = new FakeTime();
  const net = new FakeNet(time);
  const pending = new Set<object>();
  const after: After = (ms, fn) => {
    const token = {};
    pending.add(token);
    const cancel = time.after(ms, () => {
      pending.delete(token);
      fn();
    });
    return () => {
      pending.delete(token);
      cancel();
    };
  };
  const visible = new Set<() => void>();
  const visits = new Visits({
    socket: net.factory,
    now: time.now,
    after,
    hidden: () => false,
    onVisible: fn => {
      const listener = (): void => fn();
      visible.add(listener);
      return () => visible.delete(listener);
    },
    random: () => 0.5,
  });
  return {
    time, net, visits,
    timers: () => pending.size,
    listeners: () => visible.size,
    show: () => [...visible].forEach(fn => fn()),
  };
}

/** For specs only: a device the spec turns and sets, read by the game every frame as the browser's would be. */
export interface FakeDevice extends Device {
  upright: boolean;
  lessMotion: boolean;
  /** A mouse or trackpad: tags show their key's number. Off by default. */
  fine: boolean;
  /** How many times `reload` was called. */
  reloads: number;
}

export function fakeDevice(): FakeDevice {
  const d = {
    upright: false,
    lessMotion: false,
    fine: false,
    portrait: () => d.upright,
    reducedMotion: () => d.lessMotion,
    finePointer: () => d.fine,
    reloads: 0,
    reload: () => { d.reloads++; },
  };
  return d;
}

/** For specs only: a sound that plays nothing and counts what the game asked of it. */
export interface FakeSound extends Sound {
  enabled: boolean;
  plays: number;
  stops: number;
  disposed: number;
  fxs: Fx[];
  /** `on()` at the moment of each `fx` call, in step with `fxs`: a sound is heard only when it was on then. */
  fxOn: boolean[];
}

export function fakeSound(): FakeSound {
  const s: FakeSound = {
    enabled: true, plays: 0, stops: 0, disposed: 0, fxs: [], fxOn: [],
    play: () => { s.plays++; },
    stop: () => { s.stops++; },
    on: () => s.enabled,
    set: on => { s.enabled = on; },
    fx: name => { s.fxs.push(name); s.fxOn.push(s.enabled); },
    dispose: () => { s.disposed++; },
  };
  return s;
}

export interface HeadlessGame {
  game: Phaser.Game;
  bridge: Bridge;
  calls: ReturnType<typeof fakeCalls>;
  live: FakeLive;
  device: FakeDevice;
  sound: FakeSound;
}

/**
 * What the per-frame scan of a spec game found since the last `takeStaleDrawings`: an Image on a removed texture, or a
 * Container whose `getBounds` throws. The shared `afterEach` (`scenes/guard.spec.ts`) fails a spec in which it found any.
 */
const stale = new Set<string>();

export function takeStaleDrawings(): string[] {
  const found = [...stale];
  stale.clear();
  return found;
}

function scanAfterEachStep(game: Phaser.Game): void {
  game.events.on(Phaser.Core.Events.POST_STEP, () => {
    for (const scene of game.scene.getScenes(false)) {
      const where = scene.sys.settings.key;
      const walk = (list: Phaser.GameObjects.GameObject[]): void => list.forEach(o => {
        if (o instanceof Phaser.GameObjects.Image && (!(o.frame as unknown as { data: unknown } | null)?.data || !game.textures.exists(o.texture.key))) {
          stale.add(`${where}: an Image on the removed texture ${o.texture?.key} (visible ${o.visible})`);
        }
        if (o instanceof Phaser.GameObjects.Container) {
          walk(o.list);
          try { Phaser.GameObjects.Container.prototype.getBounds.call(o); } catch (e) { stale.add(`${where}: a Container's getBounds threw: ${(e as Error).message}`); }
        }
      });
      walk(scene.children.list);
    }
  });
}

/**
 * A game with every scene behind a fake bridge whose calls the spec settles, visits on the fake network and a device
 * the spec controls. `width` sets the canvas (16:9). It runs on the Canvas renderer by default, so every drawing is
 * baked into textures as in a browser (a `Phaser.HEADLESS` game bakes nothing: no texture there can go stale, and a
 * Graphics has no bounds), and every step is scanned (`takeStaleDrawings`).
 */
export function headlessGame(data: Partial<GameData>, width: number = C.ui.stage.w, type: number = Phaser.CANVAS): HeadlessGame {
  const calls = fakeCalls();
  const bridge = fakeBridge(calls, data);
  const live = fakeLive();
  const device = fakeDevice();
  const sound = fakeSound();
  const game = new Phaser.Game({
    type,
    width,
    height: (width * C.ui.stage.h) / C.ui.stage.w,
    audio: { noAudio: true },
    banner: false,
    // never an opaque canvas: it would go back to Phaser's canvas pool opaque for good (see `look/canvas-pool.ts`)
    transparent: true,
    callbacks: { preBoot: g => { g.registry.set(BRIDGE_KEY, bridge); g.registry.set(DEVICE_KEY, device); g.registry.set(SOUND_KEY, sound); attachVisits(g, live.visits); } },
    scene: SCENES,
  });
  catchSteps(game); // as the host does
  scanAfterEachStep(game);
  return { game, bridge, calls, live, device, sound };
}

/** The notice covering a game stopped by an error (`scenes/guard.ts`), if any. */
export function brokenNotice(): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.${BROKEN_NOTICE_CLASS}`);
}

/** Clicks the notice's Reload as a person would once it is armed: a click whose `timeStamp` is `C.ui.reloadArmMs` on. */
export function pressReload(): void {
  const e = new MouseEvent('click', { bubbles: true });
  Object.defineProperty(e, 'timeStamp', { value: performance.now() + C.ui.reloadArmMs });
  brokenNotice()!.querySelector('button')!.dispatchEvent(e);
}

/** Every object `scene` shows, containers opened. */
export function shown(scene: Phaser.Scene): Phaser.GameObjects.GameObject[] {
  const out: Phaser.GameObjects.GameObject[] = [];
  const walk = (list: Phaser.GameObjects.GameObject[]): void => list.forEach(o => {
    out.push(o);
    if (o instanceof Phaser.GameObjects.Container) walk(o.list);
  });
  walk(scene.children.list);
  return out;
}

export function texts(scene: Phaser.Scene): string[] {
  return shown(scene).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map(t => t.text);
}

/** Every kit button in `scene` whose caption is `caption`. */
export function buttonsOf(scene: Phaser.Scene, caption: string): Phaser.GameObjects.Container[] {
  return shown(scene).filter((o): o is Phaser.GameObjects.Container =>
    o instanceof Phaser.GameObjects.Container && o.list.some(c => c instanceof Phaser.GameObjects.Text && c.text === caption));
}

/**
 * The mouse goes down or up at stage point `x, y` through Phaser's own input manager, which hit-tests every scene
 * then and there, as a real press does (the spec's canvas is stage size, so page and stage units agree).
 * It proves nothing about depth: a headless game never fills `camera.renderList`, so Phaser's hit order there ignores
 * depth and takes the earliest-made object, not the top one. Never use it to show which of two overlapping objects
 * gets a press.
 */
export function mouse(game: Phaser.Game, kind: 'down' | 'up', x: number, y: number): void {
  const event = { pageX: x, pageY: y, clientX: x, clientY: y, target: game.canvas, button: 0, buttons: kind === 'down' ? 1 : 0, timeStamp: performance.now(), preventDefault: () => undefined } as unknown as MouseEvent;
  withStagePoints(game, input => (kind === 'down' ? input.onMouseDown(event) : input.onMouseUp(event)));
}

interface MouseInput {
  onMouseDown(e: MouseEvent): void;
  onMouseUp(e: MouseEvent): void;
  onMouseMove(e: MouseEvent): void;
  onMouseWheel(e: WheelEvent): void;
}

/** The mouse moves to stage point `x, y` through Phaser's own input manager, the left button `held` or not. */
export function mouseMove(game: Phaser.Game, x: number, y: number, held: boolean): void {
  const event = { pageX: x, pageY: y, clientX: x, clientY: y, target: game.canvas, button: 0, buttons: held ? 1 : 0, timeStamp: performance.now(), preventDefault: () => undefined } as unknown as MouseEvent;
  withStagePoints(game, input => input.onMouseMove(event));
}

/** The wheel turns `deltaY` pixels with the pointer at stage point `x, y`, through Phaser's own input manager. */
export function wheel(game: Phaser.Game, x: number, y: number, deltaY: number): void {
  const event = { pageX: x, pageY: y, clientX: x, clientY: y, target: game.canvas, buttons: 0, deltaX: 0, deltaY, deltaZ: 0, deltaMode: 0, timeStamp: performance.now(), preventDefault: () => undefined } as unknown as WheelEvent;
  withStagePoints(game, input => input.onMouseWheel(event));
}

/** Phaser's mouse handlers, which its typings keep private, run with page points taken as stage points (a headless canvas is in no page). */
function withStagePoints(game: Phaser.Game, run: (input: MouseInput) => void): void {
  const scale = game.scale;
  const [tx, ty] = [scale.transformX, scale.transformY];
  scale.transformX = (px: number) => px;
  scale.transformY = (py: number) => py;
  try {
    run(game.input as unknown as MouseInput);
  } finally {
    [scale.transformX, scale.transformY] = [tx, ty];
  }
}

/** Every icon button in `scene` named `name` (`left`, `right`, `gear`, `close`). */
export function iconButtonsOf(scene: Phaser.Scene, name: string): Phaser.GameObjects.Container[] {
  return shown(scene).filter((o): o is Phaser.GameObjects.Container => o instanceof Phaser.GameObjects.Container && o.name === name);
}

/** Presses and releases `target` as a pointer would. */
export function tap(target: Phaser.GameObjects.GameObject): void {
  target.emit('pointerdown');
  target.emit('pointerup');
}
