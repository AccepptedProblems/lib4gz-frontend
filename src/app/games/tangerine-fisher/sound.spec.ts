import { AudioLike, Fx, makeSound, silentSound, SOUND_STORAGE_KEY, SoundDeps, TUNE_FILES } from './sound';
import { C } from './constants';

interface Pending<T> { resolve(v: T): void; reject(e: Error): void }
const later = <T>(into: Pending<T>[]): Promise<T> => new Promise<T>((resolve, reject) => into.push({ resolve, reject }));

interface Osc { type: string; freqs: [number, number][]; ramps: [number, number][]; connected: unknown; started: number[]; stopped: number[]; disconnected: number; onended: (() => void) | null }
interface Gn { node: unknown; sets: [number, number][]; ramps: [number, number][]; connectedTo: unknown; disconnected: number }

/** A context, a network and a tab that the spec controls: no audio, no request. */
function fakes(): {
  deps: SoundDeps; ctx: AudioLike & { started: number; stopped: number; resumes: number; suspends: number; closed: number; gain: number; looped: boolean; decodes: number; oscillators: Osc[]; gains: Gn[]; time: number; makeOscillatorThrows: boolean };
  state: { stored: string | null; hidden: boolean; noContext: boolean; storageThrows: boolean; refuse: Set<string>; decodeRefuses: Set<number>; hold: boolean; holdDecode: boolean; closeThrows: boolean };
  /** Fetches and decodes held while `hold` or `holdDecode` is set: the spec lands each one. */
  held: { fetches: Pending<ArrayBuffer>[]; decodes: Pending<unknown>[] };
  fetched: string[]; logs: string[]; show(): void; gesture(): void; listeners(): number; contexts(): number;
} {
  const state = { stored: null as string | null, hidden: false, noContext: false, storageThrows: false, refuse: new Set<string>(), decodeRefuses: new Set<number>(), hold: false, holdDecode: false, closeThrows: false };
  const held = { fetches: [] as Pending<ArrayBuffer>[], decodes: [] as Pending<unknown>[] };
  const fetched: string[] = [];
  const logs: string[] = [];
  const visible = new Set<() => void>();
  const gestures = new Set<() => void>();
  let made = 0;
  let decodes = 0;
  const ctx = {
    decodes: 0, oscillators: [] as Osc[], gains: [] as Gn[], time: 5, makeOscillatorThrows: false,
    get currentTime(): number { return ctx.time; },
    state: 'suspended', destination: {}, started: 0, stopped: 0, resumes: 0, suspends: 0, closed: 0, gain: -1, looped: false,
    resume: () => { ctx.resumes++; ctx.state = 'running'; return Promise.resolve(); },
    suspend: () => { ctx.suspends++; ctx.state = 'suspended'; return Promise.resolve(); },
    close: () => { ctx.closed++; if (state.closeThrows) throw new Error('close threw'); return Promise.resolve(); },
    decodeAudioData: () => (++ctx.decodes, state.holdDecode ? later(held.decodes) : state.decodeRefuses.has(++decodes) ? Promise.reject(new Error('cannot decode')) : Promise.resolve({ tune: true })),
    createGain: () => {
      const rec: Gn = { node: null, sets: [], ramps: [], connectedTo: null, disconnected: 0 };
      ctx.gains.push(rec);
      const g = {
        gain: { value: 0, setValueAtTime: (v: number, t: number) => { rec.sets.push([v, t]); }, exponentialRampToValueAtTime: (v: number, t: number) => { rec.ramps.push([v, t]); } },
        connect: (to: unknown) => { ctx.gain = g.gain.value; rec.connectedTo = to; },
        disconnect: () => { rec.disconnected++; },
      };
      rec.node = g;
      return g;
    },
    createOscillator: () => {
      if (ctx.makeOscillatorThrows) throw new Error('no oscillator');
      const rec: Osc = { type: '', freqs: [], ramps: [], connected: null, started: [], stopped: [], disconnected: 0, onended: null };
      ctx.oscillators.push(rec);
      return {
        get type() { return rec.type; }, set type(v: string) { rec.type = v; },
        frequency: { setValueAtTime: (v: number, t: number) => { rec.freqs.push([v, t]); }, exponentialRampToValueAtTime: (v: number, t: number) => { rec.ramps.push([v, t]); } },
        connect: (to: unknown) => { rec.connected = to; }, disconnect: () => { rec.disconnected++; },
        start: (t: number) => { rec.started.push(t); }, stop: (t: number) => { rec.stopped.push(t); },
        get onended() { return rec.onended; }, set onended(f: (() => void) | null) { rec.onended = f; },
      };
    },
    createBufferSource: () => ({ buffer: null as unknown, loop: false, connect: () => undefined, disconnect: () => undefined,
      start() { ctx.started++; ctx.looped = this.loop; }, stop: () => { ctx.stopped++; } }),
  };
  const deps: SoundDeps = {
    context: () => { made++; return state.noContext ? null : ctx; },
    fetch: url => { fetched.push(url); if (state.hold) return later(held.fetches); return state.refuse.has(url) ? Promise.reject(new Error(`${url}: 404`)) : Promise.resolve(new ArrayBuffer(8)); },
    read: () => { if (state.storageThrows) throw new Error('storage'); return state.stored; },
    write: v => { if (state.storageThrows) throw new Error('storage'); state.stored = v; },
    hidden: () => state.hidden,
    onVisibility: fn => { visible.add(fn); return () => visible.delete(fn); },
    onGesture: fn => { gestures.add(fn); return () => gestures.delete(fn); },
    log: m => logs.push(m),
  };
  return { deps, ctx, state, held, fetched, logs, show: () => [...visible].forEach(f => f()), gesture: () => [...gestures].forEach(f => f()), listeners: () => visible.size + gestures.size, contexts: () => made };
}

/** Lets the promises of a fetch and a decode settle. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('tangerine fisher sound', () => {
  it('is on by default and plays the Ogg tune once, looped, at the music volume, however often play is called', async () => {
    const f = fakes();
    const s = makeSound(f.deps);
    expect(s.on()).toBeTrue();
    s.play();
    s.play();
    await settle();
    s.play();
    await settle();
    expect(f.fetched).toEqual([TUNE_FILES[0]]);
    expect(f.ctx.started).toBe(1);
    expect(f.ctx.looped).toBeTrue();
    expect(f.ctx.gain).toBe(C.ui.sound.musicVolume);
  });

  it('is off when the saved choice says off, plays nothing and fetches nothing; on needs no saved value', async () => {
    const f = fakes();
    f.state.stored = 'off';
    const s = makeSound(f.deps);
    expect(s.on()).toBeFalse();
    s.play();
    await settle();
    expect(f.fetched).toEqual([]);
    expect(f.contexts()).toBe(0);
    expect(f.ctx.started).toBe(0);
    f.state.stored = 'anything else';
    expect(makeSound(f.deps).on()).toBeTrue();
  });

  it('saves a switch under lib4gz.fisher.sound: off when off, nothing when on; off stops the tune and on plays it again', async () => {
    const f = fakes();
    const s = makeSound(f.deps);
    s.play();
    await settle();
    s.set(false);
    expect(f.state.stored).toBe('off');
    expect(SOUND_STORAGE_KEY).toBe('lib4gz.fisher.sound');
    expect(s.on()).toBeFalse();
    expect(f.ctx.stopped).toBe(1);
    s.play();
    await settle();
    expect(f.ctx.started).toBe(1);
    s.set(true);
    await settle();
    expect(f.state.stored).toBeNull();
    expect(f.ctx.started).toBe(2);
    expect(f.fetched.length).withContext('the tune is fetched once').toBe(1);
  });

  it('stop stops the tune, and play starts it again without fetching it again', async () => {
    const f = fakes();
    const s = makeSound(f.deps);
    s.play();
    await settle();
    s.stop();
    expect(f.ctx.stopped).toBe(1);
    s.play();
    await settle();
    expect(f.ctx.started).toBe(2);
    expect(f.fetched.length).toBe(1);
  });

  it('tries the AAC file when the Ogg cannot be decoded, and when it cannot be read', async () => {
    const decode = fakes();
    decode.state.decodeRefuses.add(1);
    makeSound(decode.deps).play();
    await settle();
    expect(decode.fetched).toEqual([...TUNE_FILES]);
    expect(decode.ctx.started).toBe(1);
    const read = fakes();
    read.state.refuse.add(TUNE_FILES[0]);
    makeSound(read.deps).play();
    await settle();
    expect(read.fetched).toEqual([...TUNE_FILES]);
    expect(read.ctx.started).toBe(1);
  });

  it('starts nothing while the tab is hidden, starts when it shows, suspends when it hides and resumes when it shows', async () => {
    const f = fakes();
    f.state.hidden = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(f.fetched).toEqual([]);
    f.state.hidden = false;
    f.show();
    await settle();
    expect(f.ctx.started).toBe(1);
    f.state.hidden = true;
    f.show();
    expect(f.ctx.suspends).toBe(1);
    const resumes = f.ctx.resumes;
    f.state.hidden = false;
    f.show();
    expect(f.ctx.resumes).toBe(resumes + 1);
    expect(f.ctx.started).withContext('the same tune goes on').toBe(1);
  });

  it('does not start the tune on a shown tab when it was never asked for, or was stopped', async () => {
    const f = fakes();
    makeSound(f.deps);
    f.show();
    f.gesture();
    const s = makeSound(f.deps);
    s.play();
    s.stop();
    f.show();
    await settle();
    expect(f.ctx.started).toBe(0);
  });

  it('before the browser allows audio, tries to resume at every play and every tap or key, and never throws', async () => {
    const f = fakes();
    f.ctx.resume = () => { f.ctx.resumes++; return new Promise<void>(() => undefined); }; // a promise that waits for a gesture
    const s = makeSound(f.deps);
    expect(() => s.play()).not.toThrow();
    await settle();
    expect(f.ctx.resumes).toBe(1);
    f.gesture();
    expect(f.ctx.resumes).toBe(2);
    expect(f.ctx.started).withContext('queued on the suspended context, plays when it runs').toBe(1);
    expect(f.logs).toEqual([]);
  });

  it('goes silent on a failure, says so once and never throws: no file, no context, a refused resume', async () => {
    const files = fakes();
    TUNE_FILES.forEach(u => files.state.refuse.add(u));
    const s = makeSound(files.deps);
    expect(() => { s.play(); s.play(); }).not.toThrow();
    await settle();
    s.play();
    await settle();
    expect(files.logs.length).toBe(1);
    expect(files.fetched.length).withContext('no third try').toBe(2);
    expect(files.ctx.started).toBe(0);
    const none = fakes();
    none.state.noContext = true;
    const t = makeSound(none.deps);
    t.play();
    t.play();
    await settle();
    expect(none.logs.length).toBe(1);
    const refused = fakes();
    refused.ctx.resume = () => Promise.reject(new Error('not allowed'));
    makeSound(refused.deps).play();
    await settle();
    expect(refused.logs).toEqual([]);
    expect(refused.ctx.started).toBe(1);
  });

  it('ignores a storage error: on, and a switch that cannot be saved still works for the page', async () => {
    const f = fakes();
    f.state.storageThrows = true;
    const s = makeSound(f.deps);
    expect(s.on()).toBeTrue();
    expect(() => s.set(false)).not.toThrow();
    expect(s.on()).toBeFalse();
  });

  it('dispose stops the tune, closes the context, takes both listeners away and leaves the sound dead', async () => {
    const f = fakes();
    const s = makeSound(f.deps);
    expect(f.listeners()).toBe(2);
    s.play();
    await settle();
    s.dispose();
    expect(f.ctx.stopped).toBe(1);
    expect(f.ctx.closed).toBe(1);
    expect(f.listeners()).toBe(0);
    s.play();
    await settle();
    expect(f.ctx.started).toBe(1);
    s.dispose();
    expect(f.ctx.closed).toBe(1);
  });

  it('does not start a tune that was fetched after stop or dispose', async () => {
    const f = fakes();
    const s = makeSound(f.deps);
    s.play();
    s.stop();
    await settle();
    expect(f.ctx.started).toBe(0);
    s.play();
    s.dispose();
    await settle();
    expect(f.ctx.started).toBe(0);
  });

  it('after dispose, a fetch that lands late and fails fetches nothing more, decodes nothing and logs nothing', async () => {
    const f = fakes();
    f.state.hold = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(f.fetched).toEqual([TUNE_FILES[0]]);
    s.dispose();
    f.held.fetches[0].reject(new Error('gone'));
    await settle();
    expect(f.fetched).withContext('no second file after dispose').toEqual([TUNE_FILES[0]]);
    expect(f.ctx.decodes).withContext('no decode after dispose').toBe(0);
    expect(f.logs).toEqual([]);
    expect(f.ctx.started).toBe(0);
    // landing with bytes does not decode them either
    const g = fakes();
    g.state.hold = true;
    const t = makeSound(g.deps);
    t.play();
    await settle();
    t.dispose();
    g.held.fetches[0].resolve(new ArrayBuffer(8));
    await settle();
    expect(g.fetched).toEqual([TUNE_FILES[0]]);
    expect(g.ctx.decodes).withContext('bytes that land after dispose are not decoded').toBe(0);
    expect(g.logs).toEqual([]);
    expect(g.ctx.started).toBe(0);
  });

  it('after dispose, a decode that lands late and fails fetches nothing more and logs nothing', async () => {
    const f = fakes();
    f.state.holdDecode = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(f.held.decodes.length).toBe(1);
    s.dispose();
    f.held.decodes[0].reject(new Error('closed context'));
    await settle();
    expect(f.fetched).toEqual([TUNE_FILES[0]]);
    expect(f.logs).toEqual([]);
    const g = fakes();
    g.state.holdDecode = true;
    const t = makeSound(g.deps);
    t.play();
    await settle();
    t.dispose();
    g.held.decodes[0].resolve({ tune: true });
    await settle();
    expect(g.ctx.started).withContext('a decode that succeeds late starts nothing').toBe(0);
    expect(g.logs).toEqual([]);
  });

  it('starts nothing when a fetch lands after set(false), and nothing more is fetched', async () => {
    const f = fakes();
    f.state.hold = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    s.set(false);
    f.held.fetches[0].resolve(new ArrayBuffer(8));
    await settle();
    expect(f.fetched).withContext('only the first file was ever asked for').toEqual([TUNE_FILES[0]]);
    expect(f.ctx.started).toBe(0);
    expect(f.logs).toEqual([]);
  });

  it('starts nothing when a decode lands after set(false)', async () => {
    const f = fakes();
    f.state.holdDecode = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(f.held.decodes.length).toBe(1);
    s.set(false);
    f.held.decodes[0].resolve({ tune: true });
    await settle();
    expect(f.fetched).toEqual([TUNE_FILES[0]]);
    expect(f.ctx.started).toBe(0);
    expect(f.logs).toEqual([]);
  });

  it('after dispose, a fallback file whose fetch lands late is not decoded, and one whose decode lands late starts nothing; nothing is logged', async () => {
    const fetching = fakes();
    fetching.state.hold = true;
    const s = makeSound(fetching.deps);
    s.play();
    await settle();
    fetching.held.fetches[0].reject(new Error('404')); // the Ogg is gone: the AAC is asked for
    await settle();
    expect(fetching.fetched).toEqual([...TUNE_FILES]);
    s.dispose();
    fetching.held.fetches[1].resolve(new ArrayBuffer(8));
    await settle();
    expect(fetching.ctx.decodes).toBe(0);
    expect(fetching.ctx.started).toBe(0);
    expect(fetching.logs).toEqual([]);
    const decoding = fakes();
    decoding.state.holdDecode = true;
    const t = makeSound(decoding.deps);
    t.play();
    await settle();
    decoding.held.decodes[0].reject(new Error('cannot decode')); // the Ogg cannot be decoded: the AAC is fetched and decoded
    await settle();
    expect(decoding.fetched).toEqual([...TUNE_FILES]);
    expect(decoding.held.decodes.length).toBe(2);
    t.dispose();
    decoding.held.decodes[1].resolve({ tune: true });
    await settle();
    expect(decoding.ctx.started).toBe(0);
    expect(decoding.logs).toEqual([]);
  });

  it('cannot make dispose throw or leave a rejection loose when the browser\'s close returns a rejected promise', async () => {
    const f = fakes();
    f.ctx.close = () => { f.ctx.closed++; return Promise.reject(new Error('already closed')); };
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(() => s.dispose()).not.toThrow();
    await settle(); // an unhandled rejection would fail the run here
    expect(f.ctx.closed).toBe(1);
    expect(f.listeners()).toBe(0);
    expect(f.logs).toEqual([]);
  });

  it('cannot make dispose throw when the browser\'s close throws', async () => {
    const f = fakes();
    f.state.closeThrows = true;
    const s = makeSound(f.deps);
    s.play();
    await settle();
    expect(() => s.dispose()).not.toThrow();
    expect(f.ctx.closed).toBe(1);
    expect(f.listeners()).toBe(0);
    expect(f.logs).toEqual([]);
  });

  describe('the short sounds', () => {
    const NAMES: Fx[] = ['choose', 'tap', 'press', 'send', 'pick'];
    /** Fakes whose context already runs: a sound is made only on a running context. */
    const up = (): ReturnType<typeof fakes> => { const f = fakes(); f.ctx.state = 'running'; return f; };

    it('makes each name once: one oscillator through one gain to the output, its wave, pitch and glide and its length as the constants say, a quick rise and fade, started and given a stop time', () => {
      for (const name of NAMES) {
        const f = up();
        const s = makeSound(f.deps);
        s.fx(name);
        const shape = C.ui.sound.fx[name];
        const secs = shape.ms / 1000;
        expect(f.ctx.oscillators.length).withContext(name).toBe(1);
        expect(f.ctx.gains.length).withContext(name).toBe(1);
        const o = f.ctx.oscillators[0];
        const g = f.ctx.gains[0];
        expect(o.type).toBe(shape.wave);
        expect(o.freqs).toEqual([[shape.hz, 5]]);
        if ('toHz' in shape) {
          expect(o.ramps.length).toBe(1);
          expect(o.ramps[0][0]).toBe(shape.toHz);
          expect(o.ramps[0][1]).toBeCloseTo(5 + secs, 6);
        } else {
          expect(o.ramps).toEqual([]);
        }
        expect(o.connected).withContext('the oscillator feeds the gain').toBe(g.node);
        expect(g.connectedTo).withContext('the gain feeds the output').toBe(f.ctx.destination);
        expect(g.sets).toEqual([[0.0001, 5]]);
        expect(g.ramps.length).toBe(2);
        expect(g.ramps[0][0]).toBe(C.ui.sound.fxVolume);
        expect(g.ramps[0][1]).withContext('a quick rise: no click').toBeLessThan(5 + 0.02);
        expect(g.ramps[1][0]).withContext('a fade to near silence').toBeLessThan(0.001);
        expect(g.ramps[1][1]).toBeCloseTo(5 + secs, 6);
        expect(o.started).toEqual([5]);
        expect(o.stopped.length).toBe(1);
        expect(o.stopped[0]).withContext('stopped after the fade').toBeGreaterThan(5 + secs);
        expect(f.logs).toEqual([]);
      }
    });

    it('gives each name its own short, quiet shape: 40 to 150 ms, under the music\'s volume, no two alike', () => {
      const shapes = NAMES.map(n => JSON.stringify(C.ui.sound.fx[n]));
      expect(new Set(shapes).size).toBe(NAMES.length);
      for (const n of NAMES) {
        expect(C.ui.sound.fx[n].ms).withContext(n).toBeGreaterThanOrEqual(40);
        expect(C.ui.sound.fx[n].ms).withContext(n).toBeLessThanOrEqual(150);
      }
      expect(C.ui.sound.fxVolume).toBeGreaterThan(0);
      expect(C.ui.sound.fxVolume).toBeLessThanOrEqual(C.ui.sound.musicVolume);
    });

    it('lets the nodes go when the sound ends and keeps none: each call makes its own pair', () => {
      const f = up();
      const s = makeSound(f.deps);
      s.fx('press');
      s.fx('press');
      expect(f.ctx.oscillators.length).toBe(2);
      expect(f.ctx.gains.length).toBe(2);
      expect(f.ctx.oscillators[0].onended).not.toBeNull();
      f.ctx.oscillators[0].onended!();
      expect(f.ctx.oscillators[0].disconnected).toBe(1);
      expect(f.ctx.gains[0].disconnected).toBe(1);
      expect(f.ctx.oscillators[1].disconnected).toBe(0);
    });

    it('makes nothing while sound is off (saved or switched), while the tab is hidden and after dispose, and makes no context then', () => {
      const saved = up();
      saved.state.stored = 'off';
      makeSound(saved.deps).fx('press');
      const switched = up();
      const s = makeSound(switched.deps);
      s.set(false);
      s.fx('choose');
      const hidden = up();
      hidden.state.hidden = true;
      makeSound(hidden.deps).fx('tap');
      const gone = up();
      const d = makeSound(gone.deps);
      d.dispose();
      d.fx('send');
      for (const f of [saved, switched, hidden, gone]) {
        expect(f.ctx.oscillators.length).toBe(0);
        expect(f.contexts()).toBe(0);
        expect(f.logs).toEqual([]);
      }
      // and it sounds again once on and shown
      switched.state.hidden = false;
      s.set(true);
      s.fx('choose');
      expect(switched.ctx.oscillators.length).toBe(1);
    });

    it('after dispose makes nothing even when the context was made before', () => {
      const f = up();
      const s = makeSound(f.deps);
      s.fx('press');
      expect(f.ctx.oscillators.length).toBe(1);
      s.dispose();
      s.fx('press');
      expect(f.ctx.oscillators.length).toBe(1);
    });

    it('makes the context when sound is on and none exists and asks it to resume; that first sound is dropped, the next one plays, and the tune shares the context', async () => {
      const f = fakes();
      const s = makeSound(f.deps);
      expect(f.contexts()).toBe(0);
      s.fx('press');
      expect(f.contexts()).toBe(1);
      expect(f.ctx.resumes).toBe(1);
      expect(f.ctx.oscillators.length).withContext('dropped: the context was not running').toBe(0);
      s.fx('pick');
      expect(f.contexts()).withContext('the same one').toBe(1);
      expect(f.ctx.resumes).withContext('running now: no new resume').toBe(1);
      expect(f.ctx.oscillators.length).toBe(1);
      s.play();
      await settle();
      expect(f.contexts()).withContext('the tune uses it too').toBe(1);
      expect(f.ctx.started).toBe(1);
    });

    it('drops every sound asked for while the context stays suspended, asks it to resume each time, and plays none of them later: once it runs the next sound is one pair', () => {
      const f = fakes();
      f.ctx.resume = () => { f.ctx.resumes++; return Promise.resolve(); }; // stays suspended: a touch that is no gesture
      const s = makeSound(f.deps);
      for (let i = 0; i < 20; i++) expect(() => s.fx(NAMES[i % NAMES.length])).not.toThrow();
      expect(f.ctx.resumes).toBe(20);
      expect(f.ctx.oscillators.length).toBe(0);
      expect(f.ctx.gains.length).toBe(0);
      f.ctx.state = 'running';
      s.fx('choose');
      expect(f.ctx.oscillators.length).withContext('nothing queued comes with it').toBe(1);
      expect(f.ctx.gains.length).toBe(1);
      expect(f.ctx.resumes).toBe(20);
    });

    it('wakes a suspended context at a tap or key and when the tab shows again, also after the tune failed, without fetching, logging or starting the tune again; not while off, hidden or disposed', async () => {
      const f = fakes();
      TUNE_FILES.forEach(u => f.state.refuse.add(u));
      f.ctx.resume = () => { f.ctx.resumes++; return Promise.resolve(); };
      const s = makeSound(f.deps);
      s.play();
      await settle();
      expect(f.logs.length).toBe(1);
      expect(f.fetched.length).toBe(2);
      const base = f.ctx.resumes;
      f.gesture();
      expect(f.ctx.resumes).withContext('a gesture wakes it').toBe(base + 1);
      expect(f.fetched.length).withContext('no new fetch').toBe(2);
      expect(f.logs.length).withContext('no new log').toBe(1);
      expect(f.ctx.started).toBe(0);
      f.state.hidden = true;
      f.show();
      expect(f.ctx.suspends).toBe(1);
      expect(f.ctx.resumes).withContext('hidden: nothing wakes it').toBe(base + 1);
      f.gesture();
      expect(f.ctx.resumes).toBe(base + 1);
      f.state.hidden = false;
      f.show();
      expect(f.ctx.resumes).withContext('shown again').toBe(base + 2);
      expect(f.fetched.length).toBe(2);
      expect(f.logs.length).toBe(1);
      f.ctx.state = 'running';
      s.fx('press');
      expect(f.ctx.oscillators.length).withContext('the short sounds work after a failed tune').toBe(1);
      f.ctx.state = 'suspended';
      s.set(false);
      f.gesture();
      f.show();
      expect(f.ctx.resumes).withContext('off: nothing wakes it').toBe(base + 2);
      s.set(true);
      const woken = f.ctx.resumes;
      s.dispose();
      f.gesture();
      f.show();
      expect(f.ctx.resumes).withContext('disposed: nothing wakes it').toBe(woken);
    });

    it('makes no context by waking: a gesture before any sound or tune makes none', () => {
      const f = fakes();
      makeSound(f.deps);
      f.gesture();
      f.show();
      expect(f.contexts()).toBe(0);
    });

    it('survives a resume that returns a rejected promise: nothing thrown, nothing logged, no rejection left loose', async () => {
      const f = fakes();
      f.ctx.resume = () => { f.ctx.resumes++; return Promise.reject(new Error('not allowed')); };
      const s = makeSound(f.deps);
      expect(() => s.fx('press')).not.toThrow();
      expect(() => f.gesture()).not.toThrow();
      await settle(); // an unhandled rejection would fail the run here
      expect(f.ctx.resumes).toBeGreaterThanOrEqual(2);
      expect(f.logs).toEqual([]);
    });

    it('logs the tune\'s failure once when play follows a sound that found no context: a maker that throws, and one that gives null', async () => {
      const throwing = fakes();
      throwing.deps.context = () => { throw new Error('no context'); };
      const s = makeSound(throwing.deps);
      expect(() => s.fx('press')).not.toThrow();
      expect(throwing.logs).toEqual([]);
      expect(() => { s.play(); s.play(); }).not.toThrow();
      await settle();
      expect(throwing.logs.length).toBe(1);
      const none = fakes();
      none.state.noContext = true;
      const t = makeSound(none.deps);
      t.fx('tap');
      expect(() => { t.play(); t.play(); }).not.toThrow();
      await settle();
      expect(none.logs.length).toBe(1);
    });

    it('never throws and never logs: an oscillator that cannot be made, a resume that throws, a context that cannot be made or that throws; the tune still plays', async () => {
      const f = up();
      f.ctx.makeOscillatorThrows = true;
      const s = makeSound(f.deps);
      expect(() => s.fx('press')).not.toThrow();
      f.ctx.makeOscillatorThrows = false;
      s.play();
      await settle();
      expect(f.ctx.started).withContext('the tune plays').toBe(1);
      s.fx('press');
      expect(f.ctx.oscillators.length).withContext('and the next sound plays').toBe(1);
      expect(f.logs).toEqual([]);

      const resume = fakes();
      resume.ctx.resume = () => { throw new Error('resume threw'); };
      expect(() => makeSound(resume.deps).fx('tap')).not.toThrow();

      const none = up();
      none.state.noContext = true;
      const n = makeSound(none.deps);
      expect(() => n.fx('tap')).not.toThrow();
      expect(none.logs).withContext('the tune\'s latch is not set by a sound').toEqual([]);
      none.state.noContext = false;
      n.fx('tap');
      expect(none.ctx.oscillators.length).withContext('no latch: it tries again').toBe(1);

      const throwing = up();
      throwing.deps.context = () => { throw new Error('no context'); };
      expect(() => makeSound(throwing.deps).fx('send')).not.toThrow();
      expect(throwing.logs).toEqual([]);
    });

    it('a failed tune does not stop a sound, and a failed sound does not silence the tune', async () => {
      const f = up();
      TUNE_FILES.forEach(u => f.state.refuse.add(u));
      const s = makeSound(f.deps);
      s.play();
      await settle();
      expect(f.logs.length).withContext('the tune failed').toBe(1);
      s.fx('press');
      expect(f.ctx.oscillators.length).toBe(1);
      expect(f.logs.length).toBe(1);
    });
  });

  it('has a silent one that touches nothing but holds the switch', () => {
    const s = silentSound();
    expect(s.on()).toBeTrue();
    s.play();
    s.fx('press');
    s.set(false);
    expect(s.on()).toBeFalse();
    s.fx('choose');
    s.dispose();
  });
});
