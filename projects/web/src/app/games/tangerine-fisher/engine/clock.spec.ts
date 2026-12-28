import { ServerClock } from './clock';
import { NET } from './numbers';

describe('ServerClock', () => {
  let t: number;
  let clock: ServerClock;

  beforeEach(() => {
    t = 0;
    clock = new ServerClock(() => t);
  });

  it('knows nothing until seeded, and reads the local clock meanwhile', () => {
    expect(clock.ready).toBeFalse();
    t = 50;
    expect(clock.serverNow()).toBe(50);
  });

  it('takes a pong over the seed, at the midpoint of its round trip', () => {
    clock.seed(10_000, 0, 0);
    expect(clock.serverNow()).toBe(10_000);
    expect(clock.sample(0, 100, 10_350)).toBeFalse();
    expect(clock.target()).toBe(10_300);
  });

  it('needs a second pong to outvote a seed more than a jump away but within the pong\'s own bounds', () => {
    clock.seed(10_000, 0, 0);
    expect(clock.sample(0, 4000, 9_000)).toBeFalse();
    expect(clock.target()).toBe(10_000);
    clock.sample(4000, 8000, 13_000);
    expect(clock.target()).toBe(7_000);
  });

  it('starts again from a new seed, forgetting every pong before it', () => {
    clock.seed(5_000, 0, 0);
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(i * 1000, i * 1000 + 40, i * 1000 + 20 + 5_000);
    expect(clock.target()).toBe(5_000);
    // The local clock stood still for ten minutes while the server ran on.
    clock.seed(8_000 + 5_000 + 600_000, 8_000, 7_900);
    expect(clock.target()).toBe(605_000);
    t = 8_000;
    expect(clock.serverNow()).toBe(613_000);
  });

  it('keeps its estimate and its samples when joined\'s bounds allow it, however late joined came', () => {
    clock.seed(5_000, 0, 0);
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(i * 1000, i * 1000 + 40, i * 1000 + 20 + 5_000);
    // A reconnect: auth went at 10 000; joined, read 1200 ms before it arrived at 12 500, allows [3800, 6300].
    clock.seed(12_500 - 1_200 + 5_000, 12_500, 10_000);
    expect(clock.target()).toBe(5_000);
    expect(clock.settled).toBeTrue();
    // Outside them it starts again from the nearest bound: here the upper, as the estimate was ahead.
    clock.seed(20_000 - 300 + 4_000, 20_000, 19_000);
    expect(clock.target()).toBe(4_700);
    expect(clock.settled).toBeFalse();
  });

  it('leaves out a slow pong far from most of the others', () => {
    clock.seed(7_000, 0, 0);
    for (let i = 0; i < NET.clockSamples - 1; i++) clock.sample(i * 1000, i * 1000 + 40, i * 1000 + 20 + 7_000);
    // Read by the server 20 ms after it left, back 5 s late: 2.5 s off, within half its round trip.
    expect(clock.sample(9000, 14_040, 9020 + 7_000)).toBeFalse();
    expect(clock.target()).toBe(7_000);
  });

  it('prefers the shortest round trips and forgets the oldest samples', () => {
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(i * 1000, i * 1000 + 40, i * 1000 + 20 + 7_000);
    clock.sample(9000, 11_000, 9000 + 1900 + 7_000);
    expect(clock.target()).toBe(7_000);
  });

  it('takes the middle of what the samples and joined allow together, so a slow pong alone does not pull it', () => {
    // joined allows [4980, 5020]; one pong held 2 s behind a late one says 4000 ± 1020.
    clock.seed(40 - 20 + 5_000, 40, 0);
    clock.sample(3000, 5040, 3020 + 5_000);
    expect(clock.target()).toBe(5_000);
  });

  it('takes the middle of what the samples allow when joined\'s bounds share nothing with them', () => {
    // joined allows only 10 000; the pongs say [9400, 9600] and [8900, 9700], close enough to start nothing again.
    clock.seed(10_000, 0, 0);
    expect(clock.sample(1_000, 1_200, 1_100 + 9_500)).toBeFalse();
    expect(clock.sample(2_000, 2_800, 2_400 + 9_300)).toBeFalse();
    expect(clock.target()).toBe(9_500);
  });

  it('leaves joined\'s bounds out once settled, so they do not hold the estimate where it was', () => {
    // joined allows [5000, 6000]; the true offset has since moved to 6500, which every pong allows (± 1000).
    clock.seed(6_000, 1_000, 0);
    clock.sample(0, 2_000, 1_000 + 6_500);
    clock.sample(1_000, 3_000, 2_000 + 6_500);
    expect(clock.target()).toBe(5_750);
    clock.sample(2_000, 4_000, 3_000 + 6_500);
    expect(clock.settled).toBeTrue();
    expect(clock.target()).toBe(6_500);
  });

  it('takes the newest pongs when a full window splits four and four and the seed agrees with neither', () => {
    // joined allows [3800, 6200]: its seed, 3800, is more than a jump from every pong. Each pong allows ± 1200.
    clock.seed(6_200, 2_400, 0);
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(i * 3000, i * 3000 + 2400, i * 3000 + 1200 + 5_000);
    // The local clock stood still 2 s: too little for a pong to start the estimate again. The newest half say 7000.
    for (let i = 8; i < 12; i++) expect(clock.sample(i * 3000, i * 3000 + 2400, i * 3000 + 1200 + 7_000)).toBeFalse();
    expect(clock.target()).toBe(7_000);
  });

  describe('a local clock that stood still', () => {
    for (const slept of [5_000, 10_000, 14_000]) {
      it(`starts again from the first pong after a ${slept / 1000} s sleep, at the nearest point it allows`, () => {
        clock.seed(5_000, 0, 0);
        for (let i = 0; i < NET.clockSamples; i++) clock.sample(i * 1000, i * 1000 + 40, i * 1000 + 20 + 5_000);
        expect(clock.settled).toBeTrue();
        // Slept: the server ran on while the local clock did not.
        expect(clock.sample(9000, 9040, 9020 + 5_000 + slept)).toBeTrue();
        expect(clock.target()).toBe(5_000 + slept - 20);
        expect(clock.settled).toBeFalse();
        expect(clock.sample(9040, 9080, 9060 + 5_000 + slept)).toBeFalse();
        expect(clock.target()).toBe(5_000 + slept);
      });
    }

    it('starts again however poor the estimate, never past the truth', () => {
      // An estimate 3 s behind; the ping is 4 s late on its way out: its bounds hold the truth, 2 s either side of
      // its midpoint, which is 2 s ahead of it.
      clock.seed(2_000, 0, 0);
      expect(clock.sample(1000, 5000, 1000 + 3_980 + 5_000)).toBeTrue();
      expect(clock.target()).toBe(4_980);
    });
  });

  describe('an honest pong never starts the estimate again', () => {
    // A pong 5 s late: it left at once and came back 5 s late, or the reverse. Its offset is up to 2.5 s off,
    // never more than half its round trip.
    for (const at of [1, 2, 5]) {
      for (const [label, out] of [['the way back', 20], ['the way out', 5_020]] as const) {
        it(`late on ${label} as sample ${at}`, () => {
          clock.seed(40 - 20 + 5_000, 40, 0);
          for (let i = 1; i <= NET.clockSamples; i++) {
            const sent = i * 3000;
            const late = i === at;
            const back = late ? 5_040 - out : 20;
            expect(clock.sample(sent, sent + (late ? out : 20) + back, sent + (late ? out : 20) + 5_000)).withContext(`sample ${i}`).toBeFalse();
            expect(Math.abs(clock.target()! - 5_000)).withContext(`sample ${i}`).toBeLessThanOrEqual(20);
          }
        });
      }
    }

    it('nor right after a joined that came 800 ms late, however late the pong', () => {
      for (const rtt of [40, 1_000, 5_040]) {
        clock = new ServerClock(() => t);
        clock.seed(1_000 - 800 + 5_000, 1_000, 0);
        // The server read its clock at either end of the round trip.
        expect(clock.sample(2_000, 2_000 + rtt, 2_000 + 5_000)).withContext(`${rtt} early`).toBeFalse();
        clock = new ServerClock(() => t);
        clock.seed(1_000 - 800 + 5_000, 1_000, 0);
        expect(clock.sample(2_000, 2_000 + rtt, 2_000 + rtt + 5_000)).withContext(`${rtt} late`).toBeFalse();
      }
    });
  });

  it('follows the estimate at once until it has three samples, then settles by a tenth of the time passed', () => {
    clock.seed(1_000 - 800 + 5_000, 1_000, 0);
    t = 1_000;
    expect(clock.serverNow()).toBe(1_000 + 4_200);
    clock.sample(1_000, 1_040, 1_020 + 5_000);
    t = 1_050;
    expect(clock.serverNow()).toBe(1_050 + 5_000);
    clock.sample(1_040, 1_080, 1_060 + 5_000);
    clock.sample(1_080, 1_120, 1_100 + 5_000);
    expect(clock.settled).toBeTrue();
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(2_000, 2_040, 2_020 + 5_300);
    t = 2_050;
    expect(clock.serverNow()).toBe(2_050 + 5_000 + 1_000 * NET.clockSlew);
  });

  it('settles toward a new estimate by a tenth of the time passed, so a countdown never jerks', () => {
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(0, 0, 0);
    expect(clock.serverNow()).toBe(0);
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(0, 0, 500);
    t = 1000;
    expect(clock.serverNow()).toBe(1000 + 1000 * NET.clockSlew);
    let last = clock.serverNow();
    for (let k = 0; k < 100; k++) {
      t += 100;
      const now = clock.serverNow();
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    expect(clock.serverNow() - t).toBe(500);
  });

  it('jumps when the estimate is more than a second off', () => {
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(0, 0, 0);
    clock.serverNow();
    for (let i = 0; i < NET.clockSamples; i++) clock.sample(0, 0, 5000);
    t = 10;
    expect(clock.serverNow()).toBe(5010);
  });
});
