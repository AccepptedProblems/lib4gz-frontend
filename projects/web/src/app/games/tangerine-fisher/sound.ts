import type Phaser from 'phaser';
import { C } from './constants';

/** The short sounds of a player's actions: a hook chosen, a water tap, a button, a typed answer sent, a fish picked. */
export type Fx = 'choose' | 'tap' | 'press' | 'send' | 'pick';

/** The game's sound: one looping tune and one switch for all of it. Plain TypeScript, no Phaser audio, no Angular. */
export interface Sound {
  /** Starts the tune if sound is on; does nothing when it plays already. Safe before the browser allows audio: it starts at the first tap or key. */
  play(): void;
  /** Stops the tune. */
  stop(): void;
  /** Whether sound is on. */
  on(): boolean;
  /** Switches all sound on or off, remembers it on this device, and plays or stops the tune. */
  set(on: boolean): void;
  /**
   * A short sound of a player's action, made from one oscillator on the tune's context. Call it from a person's action: it
   * makes the context when none exists and resumes a suspended one. Nothing while sound is off, the tab is hidden or after
   * `dispose`; a failure is silent.
   */
  fx(name: Fx): void;
  /** Stops the tune, closes the audio and takes every listener away. */
  dispose(): void;
}

/** The game registry's key for the `Sound`. */
export const SOUND_KEY = 'fisherSound';

/** The `Sound` of a scene's game, or of the game itself; a game with none gets a silent one, kept in its registry. */
export function soundOf(holder: { registry: Phaser.Data.DataManager }): Sound {
  const held = holder.registry.get(SOUND_KEY) as Sound | undefined;
  if (held) return held;
  const silent = silentSound();
  holder.registry.set(SOUND_KEY, silent);
  return silent;
}

/** A sound that makes no request and no noise: the contact sheet and the demo. It still holds the switch, so the button shows. */
export function silentSound(): Sound {
  let on = true;
  return { play: () => undefined, stop: () => undefined, on: () => on, set: v => { on = v; }, fx: () => undefined, dispose: () => undefined };
}

/** The part of an `AudioContext` the tune needs. */
export interface AudioLike {
  state: string;
  destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<unknown>;
  currentTime: number;
  createGain(): {
    gain: { value: number; setValueAtTime(value: number, at: number): void; exponentialRampToValueAtTime(value: number, at: number): void };
    connect(to: unknown): void;
    disconnect(): void;
  };
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(value: number, at: number): void; exponentialRampToValueAtTime(value: number, at: number): void };
    connect(to: unknown): void;
    disconnect(): void;
    start(at: number): void;
    stop(at: number): void;
    onended: (() => void) | null;
  };
  createBufferSource(): { buffer: unknown; loop: boolean; connect(to: unknown): void; disconnect(): void; start(): void; stop(): void };
}

/** Everything the sound takes from the browser, so its spec needs no audio and no network. */
export interface SoundDeps {
  /** A new audio context, or null where the browser has none. */
  context(): AudioLike | null;
  /** The bytes of a file; rejects when it cannot be read. */
  fetch(url: string): Promise<ArrayBuffer>;
  /** The saved choice: 'off', or null for on. */
  read(): string | null;
  /** Saves the choice: 'off', or null to clear it. */
  write(value: string | null): void;
  hidden(): boolean;
  /** Calls `fn` at every change of the tab's visibility; returns the way to stop. */
  onVisibility(fn: () => void): () => void;
  /** Calls `fn` at every tap or key (a gesture that lets the browser start audio); returns the way to stop. */
  onGesture(fn: () => void): () => void;
  /** Says a failure, once. */
  log(message: string): void;
}

/** The tune's files in the order tried: Ogg first, AAC for a browser that cannot decode Ogg. */
export const TUNE_FILES = ['/audio/fisher-loop.ogg', '/audio/fisher-loop.m4a'] as const;

/** The localStorage key of the choice: 'off' when off, absent when on. */
export const SOUND_STORAGE_KEY = 'lib4gz.fisher.sound';

/**
 * Plays the tune through the Web Audio API on the context it makes or resumes, once the browser allows audio. The tune
 * is fetched and decoded at most once. A hidden tab suspends it and a shown one resumes it. Any failure leaves the game
 * silent, is logged once and never throws.
 */
export function makeSound(deps: SoundDeps): Sound {
  let enabled = true;
  try { enabled = deps.read() !== 'off'; } catch { /* a storage error: on */ }
  /** `play` was called and not `stop`: the tune is wanted. */
  let wanted = false;
  let failed = false;
  let disposed = false;
  let ctx: AudioLike | null = null;
  let gain: ReturnType<AudioLike['createGain']> | null = null;
  let source: ReturnType<AudioLike['createBufferSource']> | null = null;
  let tune: Promise<unknown> | null = null;

  const fail = (why: unknown): void => {
    if (failed || disposed) return;
    failed = true;
    try { deps.log(`Tangerine Fisher: no sound (${why instanceof Error ? why.message : String(why)})`); } catch { /* never throws */ }
  };

  const decoded = async (made: AudioLike): Promise<unknown> => {
    let last: unknown = new Error('no tune file');
    for (const url of TUNE_FILES) {
      // after dispose a late promise does nothing: no fetch, no decode
      if (disposed) throw new Error('disposed');
      try {
        const bytes = await deps.fetch(url);
        if (disposed) throw new Error('disposed');
        return await made.decodeAudioData(bytes);
      } catch (e) {
        last = e;
        if (disposed) break;
      }
    }
    throw last;
  };

  const live = (): boolean => !disposed && !failed && wanted && enabled && !deps.hidden();

  const begin = (): void => {
    if (!live()) return;
    try {
      ctx ??= deps.context();
      if (!ctx) { fail('no audio in this browser'); return; }
      const made = ctx;
      // before a first tap or key the browser keeps it suspended: this promise waits, the gesture below tries again
      if (made.state !== 'running') made.resume().catch(() => undefined);
      if (source) return;
      tune ??= decoded(made);
      void tune.then(buffer => {
        if (!live() || source || ctx !== made) return;
        gain ??= made.createGain();
        gain.gain.value = C.ui.sound.musicVolume;
        gain.connect(made.destination);
        const s = made.createBufferSource();
        s.buffer = buffer;
        s.loop = true;
        s.connect(gain);
        s.start();
        source = s;
      }).catch(fail);
    } catch (e) {
      fail(e);
    }
  };

  const end = (): void => {
    const s = source;
    source = null;
    if (!s) return;
    try { s.stop(); s.disconnect(); } catch { /* already stopped */ }
  };

  /** One short sound: an oscillator through a gain, both let go when it ends. Never throws and never touches the tune's failure latch. */
  const fx = (name: Fx): void => {
    try {
      if (disposed || !enabled || deps.hidden()) return;
      // always called from a person's action, so it may make the context and wake a suspended one
      ctx ??= deps.context();
      if (!ctx) return;
      // a suspended context's clock stands still: a sound scheduled now would wait and play with every other one at the wake
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => undefined);
        return;
      }
      const shape = C.ui.sound.fx[name];
      const secs = shape.ms / 1000;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = shape.wave;
      osc.frequency.setValueAtTime(shape.hz, t0);
      if ('toHz' in shape) osc.frequency.exponentialRampToValueAtTime(shape.toHz, t0 + secs);
      // a quick rise and a fade to near silence: no click at either end
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(C.ui.sound.fxVolume, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + secs);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* already let go */ } };
      osc.start(t0);
      osc.stop(t0 + secs + 0.02);
    } catch { /* a short sound that fails is a silent one */ }
  };

  const guarded = (fn: () => void): void => {
    try { fn(); } catch (e) { fail(e); }
  };

  /** Wakes the context the tune is not (or no longer) waking, so the short sounds work after a failed tune. Makes no context. */
  const wake = (): void => {
    try {
      if (disposed || !enabled || deps.hidden() || !ctx || ctx.state === 'running') return;
      ctx.resume().catch(() => undefined);
    } catch { /* a wake that fails is a context that stays asleep */ }
  };

  const stopVisibility = deps.onVisibility(() => guarded(() => {
    if (deps.hidden()) ctx?.suspend().catch(() => undefined);
    else if (live()) begin();
    else wake();
  }));
  const stopGesture = deps.onGesture(() => { if (live()) begin(); else wake(); });

  const sound: Sound = {
    play: () => { wanted = true; begin(); },
    stop: () => { wanted = false; end(); },
    on: () => enabled,
    set: on => {
      enabled = on;
      try { deps.write(on ? null : 'off'); } catch { /* a storage error: kept for this page only */ }
      if (on) sound.play(); else end();
    },
    fx,
    dispose: () => {
      if (disposed) return;
      end();
      disposed = true;
      stopVisibility();
      stopGesture();
      const closing = ctx;
      ctx = null;
      try { closing?.close().catch(() => undefined); } catch { /* a close that throws must not stop the page going */ }
    },
  };
  return sound;
}

/** The sound on this browser: Web Audio, `fetch`, `localStorage` and the page's own events. */
export function browserSound(): Sound {
  return makeSound({
    context: () => {
      const make = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      return make ? (new make() as unknown as AudioLike) : null;
    },
    fetch: url => window.fetch(url).then(r => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.arrayBuffer();
    }),
    read: () => localStorage.getItem(SOUND_STORAGE_KEY),
    write: value => (value === null ? localStorage.removeItem(SOUND_STORAGE_KEY) : localStorage.setItem(SOUND_STORAGE_KEY, value)),
    hidden: () => document.visibilityState === 'hidden',
    onVisibility: fn => {
      document.addEventListener('visibilitychange', fn);
      return () => document.removeEventListener('visibilitychange', fn);
    },
    onGesture: fn => {
      // pointerup and keydown, not pointerdown: iOS lets audio start from the end of a tap, not its start
      document.addEventListener('pointerup', fn, true);
      document.addEventListener('keydown', fn, true);
      document.addEventListener('click', fn, true); // the one every browser counts as a person's gesture
      return () => {
        document.removeEventListener('pointerup', fn, true);
        document.removeEventListener('keydown', fn, true);
        document.removeEventListener('click', fn, true);
      };
    },
    log: message => console.warn(message),
  });
}
