import Phaser from 'phaser';
import { C } from '../constants';

type Obj = Phaser.GameObjects.GameObject;
type Faded = Obj & { alpha: number; setAlpha(value: number): unknown };

/**
 * The lowest alpha of an object fading in. Phaser hit-tests no object whose alpha is exactly 0 (`willRender`), and a
 * button must take a press from its first frame.
 */
const FLOOR = 0.001;

/**
 * The most a fade moves in one frame, in ms. A scene's `create` draws on its clock's `now`, which Phaser moves to the
 * frame's time only at the scene's next update (on a second start of a scene it is where the last visit left it), and a
 * tab shown again comes back after a long gap: neither may finish a fade in one jump.
 */
const MAX_STEP = 34;

/** One name's objects and where their fade stands: `k` (0 gone, 1 full) was `k0` at `t0` on the helper's clock, and moves by `dir`. */
interface Entry {
  key: string;
  objects: Obj[];
  k0: number;
  t0: number;
  dir: 1 | -1;
}

/**
 * Fades what comes and goes inside a screen, over `C.ui.fadeMs` of the scene's time. A scene owns one and hands it
 * every redraw of a group of widgets (`draw`): the objects drawn now, under a name each. A name the group's last draw
 * did not have fades in from 0; a name it had keeps the alpha it had reached, and its old objects are destroyed at once;
 * a name the group no longer has keeps its last objects, which take no input from then on, fade out and are destroyed.
 * Until they go they are drawn last among the scene's objects of their own depth, also over what the scene draws while
 * they fade: each `draw` and each `tick` puts them back there.
 * Its clock is the scene's time given to `draw` and `tick`, moved at most `MAX_STEP` a frame.
 * The helper multiplies each object's own alpha (as it was when first handed over), never replaces it, and owns every
 * object handed to it: the scene never destroys one itself, and `clear` (the scene's end) destroys what is left. It
 * draws nothing, never delays or blocks a press, and moves only what is fading (`tick`, from the scene's `update`).
 */
export class Fades {
  private readonly named = new Map<string, Entry>();
  private readonly moving = new Set<Entry>();
  /** Each object's own alpha, taken when it was first handed over. */
  private readonly base = new Map<Obj, number>();
  /** The helper's clock, and the scene's time it was last moved to. */
  private now = 0;
  private last: number | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly ms: number = C.ui.fadeMs) {}

  /** One redraw of `group`: `parts` holds every name it shows now with its objects. An object handed again is kept. */
  draw(group: string, parts: Readonly<Record<string, readonly Obj[]>>, time: number): void {
    this.move(time);
    const now = this.now;
    const prefix = `${group}\n`;
    const kept = new Set<Obj>();
    for (const objects of Object.values(parts)) for (const o of objects) kept.add(o);
    for (const [key, old] of this.named) {
      if (!key.startsWith(prefix) || key.slice(prefix.length) in parts) continue;
      // gone from this draw: what is not handed again fades out, and nothing of it takes a press any more
      old.objects = old.objects.filter(o => !kept.has(o));
      if (old.dir === -1) continue;
      const k = this.reached(old, now);
      for (const o of old.objects) this.leave(o);
      Object.assign(old, { k0: k, t0: now, dir: -1 });
      this.moving.add(old);
      this.show(old, now);
    }
    for (const [name, objects] of Object.entries(parts)) {
      const key = prefix + name;
      const old = this.named.get(key);
      const k = old ? this.reached(old, now) : 0;
      if (old) {
        this.moving.delete(old);
        for (const o of old.objects) if (!kept.has(o)) this.drop(o);
      }
      for (const o of objects) if (!this.base.has(o)) this.base.set(o, alphaOf(o));
      const entry: Entry = { key, objects: [...objects], k0: k, t0: now, dir: 1 };
      this.named.set(key, entry);
      if (k < 1) this.moving.add(entry);
      this.show(entry, now);
    }
    this.raise();
  }

  /** Moves every fade by the scene's time; destroys what has faded out. Does nothing while nothing fades. */
  tick(time: number): void {
    if (this.moving.size === 0) {
      this.last = time;
      return;
    }
    this.move(time);
    for (const e of [...this.moving]) {
      const k = this.show(e, this.now);
      if (e.dir === 1 && k >= 1) this.moving.delete(e);
      if (e.dir === -1 && k <= 0) {
        this.moving.delete(e);
        if (this.named.get(e.key) === e) this.named.delete(e.key);
        for (const o of e.objects) this.drop(o);
      }
    }
    this.raise();
  }

  /** Whether `o` is held here (shown or fading out): a scene that empties itself leaves it to the helper. */
  owns(o: Obj): boolean {
    return this.base.has(o);
  }

  /** Whether `o` is fading out: it takes no input and is destroyed when the fade ends. For specs. */
  leaving(o: Obj): boolean {
    for (const e of this.named.values()) if (e.dir === -1 && e.objects.includes(o)) return true;
    return false;
  }

  /** Whether any fade moves. For specs. */
  get busy(): boolean {
    return this.moving.size > 0;
  }

  /** The scene's end, or a group's end with it: destroys every object held, shown or fading. */
  clear(): void {
    for (const o of [...this.base.keys()]) this.drop(o);
    this.named.clear();
    this.moving.clear();
  }

  /** Moves the helper's clock to the scene's `time`: by the time since the last move, at most `MAX_STEP`. */
  private move(time: number): void {
    if (this.last !== null) this.now += Math.min(Math.max(time - this.last, 0), MAX_STEP);
    this.last = time;
  }

  private reached(e: Entry, time: number): number {
    return Math.min(1, Math.max(0, e.k0 + (e.dir * (time - e.t0)) / this.ms));
  }

  /** Sets each object's alpha for where its fade stands at `time`, and returns that. */
  private show(e: Entry, time: number): number {
    const k = this.reached(e, time);
    // smooth at both ends; a fade coming in never sits at exactly 0, so a press works from its first frame
    const eased = k * k * (3 - 2 * k);
    const f = k >= 1 ? 1 : e.dir === 1 ? Math.max(eased, FLOOR) : eased;
    for (const o of e.objects) {
      if (!o.scene || !('setAlpha' in o)) continue; // destroyed by someone else, or nothing to fade
      (o as Faded).setAlpha((this.base.get(o) ?? 1) * f);
    }
    return k;
  }

  /** From now on `o` takes no press and no hover. */
  private leave(o: Obj): void {
    if (!o.scene) return;
    const off = (x: Obj): void => {
      if (x.input) x.removeInteractive();
      if (x instanceof Phaser.GameObjects.Container) x.list.forEach(off);
    };
    off(o);
  }

  /**
   * Puts what is fading out at the end of the scene's display list, in the order it had, so the depth sort draws it last
   * among the objects of its own depth: over a backdrop or a widget the scene drew after it left. Depths are not
   * touched, nor the order of the rest. Called at the end of every `draw` and `tick`: a scene may draw outside the
   * helper (Home's backdrop, in a redraw from the host), and its `update` ticks before the frame is drawn.
   */
  private raise(): void {
    const list = this.scene.children;
    const up: Obj[] = [];
    for (const e of this.moving) {
      if (e.dir === -1) for (const o of e.objects) if (o.scene && !o.parentContainer && o.displayList === list) up.push(o);
    }
    if (up.length === 0) return;
    up.sort((a, b) => list.getIndex(a) - list.getIndex(b));
    for (const o of up) list.bringToTop(o);
    list.queueDepthSort();
  }

  private drop(o: Obj): void {
    this.base.delete(o);
    o.destroy();
  }
}

function alphaOf(o: Obj): number {
  return 'alpha' in o && typeof (o as Faded).alpha === 'number' ? (o as Faded).alpha : 1;
}
