import type Phaser from 'phaser';
import { FisherRoom } from '../../shared/models';
import { Bridge } from './bridge';
import { checkRoom, LiveConnection, TokenSource } from './engine/connection';
import { NET } from './engine/numbers';
import { RefusedOf } from './engine/room';
import { After, SocketFactory } from './engine/socket';

/**
 * A visit to a room: one live connection from the lobby until the person leaves or the game is over. It lives in
 * the game's registry, outside every scene, so the lobby, the rounds and the ranking share it. Plain TypeScript:
 * everything that touches the browser is handed in.
 */

/** What a visit needs from the browser; a spec hands in the engine's fakes. */
export interface VisitDeps {
  socket: SocketFactory;
  /** The browser's monotonic clock in ms (`performance.now`). */
  now: () => number;
  after: After;
  /** True while the tab is hidden. */
  hidden: () => boolean;
  /** Calls `fn` each time the tab becomes visible; returns what stops it. */
  onVisible: (fn: () => void) => () => void;
  random?: () => number;
}

export class RoomVisit {
  readonly live: LiveConnection;
  private closed = false;
  /** What closing lets go of: the visibility listener, a room check, held textures. */
  private readonly cleanups = new Set<() => void>();
  /** The last refusal a screen of this visit has shown. */
  private shownRefusal = 0;

  constructor(readonly room: FisherRoom, private readonly bridge: Bridge, private readonly deps: VisitDeps) {
    this.live = new LiveConnection({
      url: room.liveUrl,
      token: force => bridge.calls.liveToken(force),
      socket: deps.socket,
      now: deps.now,
      after: deps.after,
      hidden: deps.hidden,
      random: deps.random,
      roomOpen: () => this.roomOpen(),
    });
    this.own(deps.onVisible(() => this.live.nudge()));
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /** Closes the connection, once, and lets go of everything the visit holds. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.live.close();
    const cleanups = [...this.cleanups];
    this.cleanups.clear();
    for (const release of cleanups) release();
  }

  /** `release` runs when the visit closes, at once if it already has. */
  own(release: () => void): void {
    if (this.closed) release();
    else this.cleanups.add(release);
  }

  /** The server's latest refusal, and what it refused, if no screen of this visit has shown it yet; marks it shown. */
  newRefusal(): { reason: string; of: RefusedOf | null } | null {
    const r = this.live.state.refusal;
    if (r === null || r.seq <= this.shownRefusal) return null;
    this.shownRefusal = r.seq;
    return { reason: r.reason, of: r.of };
  }

  /**
   * After a 4003: asks the host to read the course's room again (`refreshRoom`) and answers with whether it is still
   * this room. A failed read writes nothing, so no answer comes and the connection counts it as "maybe".
   */
  private roomOpen(): Promise<boolean> {
    return new Promise(resolve => {
      const before = this.bridge.data.room;
      const done = (): void => {
        this.cleanups.delete(done);
        stop();
        cancel();
      };
      const stop = this.bridge.onDataChanged(data => {
        if (data.room === before) return;
        done();
        resolve(data.room !== null && data.room.id === this.room.id);
      });
      const cancel = this.deps.after(NET.roomCheckMs, done);
      this.own(done);
      this.bridge.intent('refreshRoom');
    });
  }
}

/** The game's one visit at a time. */
export class Visits {
  private visit: RoomVisit | null = null;
  private disposed = false;

  constructor(private readonly deps: VisitDeps) {}

  get current(): RoomVisit | null {
    return this.visit;
  }

  /** Closes the visit in hand, if any, then opens one to `room`. Null once disposed. */
  begin(room: FisherRoom, bridge: Bridge): RoomVisit | null {
    if (this.disposed) return null;
    this.end();
    const visit = new RoomVisit(room, bridge, this.deps);
    this.visit = visit;
    visit.live.open();
    return visit;
  }

  /** Closes the visit in hand, if any. */
  end(): void {
    const visit = this.visit;
    this.visit = null;
    visit?.close();
  }

  /** After the host's Close room on Home: asks the live room at `url` to read its row again (`checkRoom`). Not once disposed. */
  check(url: string, token: TokenSource): void {
    if (this.disposed) return;
    checkRoom({ url, token, socket: this.deps.socket, after: this.deps.after });
  }

  /** The page or the game goes: closes the visit and opens no other. */
  dispose(): void {
    this.disposed = true;
    this.end();
  }
}

/** The key the host stores the visits under in the game registry. */
export const VISITS_KEY = 'visits';

export function visitsOf(scene: Phaser.Scene): Visits {
  return scene.registry.get(VISITS_KEY) as Visits;
}

/** In `preBoot`: puts `visits` in the game's registry and disposes it when the game is destroyed (`Phaser.Core.Events.DESTROY`). */
export function attachVisits(game: Phaser.Game, visits: Visits): void {
  game.registry.set(VISITS_KEY, visits);
  game.events.once('destroy', () => visits.dispose());
}
