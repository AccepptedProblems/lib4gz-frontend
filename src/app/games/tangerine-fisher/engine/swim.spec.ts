import cases from './cases.json';
import { arrivesAt, durationMs, hasArrived, points, positionAt, slotPoint } from './swim';

/** Every case of the file the backend's engine tests run too. */
describe('the shared cases', () => {
  it('holds cases of both kinds', () => {
    expect(cases.swim.length).toBeGreaterThan(20);
    expect(cases.points.length).toBeGreaterThan(10);
  });

  for (const c of cases.swim) {
    it(`swim: ${c.name}`, () => {
      const swim = { from: c.from, to: c.to, at: 0 };
      const at = positionAt(swim, c.atMs, c.speed);
      expect(Math.abs(at.x - c.expect.x)).toBeLessThanOrEqual(0.000001);
      expect(Math.abs(at.y - c.expect.y)).toBeLessThanOrEqual(0.000001);
      expect(arrivesAt(swim, c.speed)).toBe(c.arrivesMs);
      expect(hasArrived(swim, c.atMs, c.speed)).toBe(c.atMs >= c.arrivesMs);
    });
  }

  for (const c of cases.points) {
    it(`points: ${c.name}`, () => {
      expect(points(c.elapsedMs, c.clockMs)).toBe(c.expect);
    });
  }
});

describe('the swim arithmetic', () => {
  it('starts a swim at its own time, not at zero', () => {
    const swim = { from: { x: 100, y: 300 }, to: { x: 700, y: 300 }, at: 1_000_000 };
    expect(durationMs(swim.from, swim.to, 600)).toBe(1000);
    expect(arrivesAt(swim, 600)).toBe(1_001_000);
    expect(positionAt(swim, 1_000_500, 600)).toEqual({ x: 400, y: 300 });
    expect(hasArrived(swim, 1_000_999, 600)).toBeFalse();
    expect(hasArrived(swim, 1_001_000, 600)).toBeTrue();
  });

  it('puts the slots where the plan says', () => {
    expect(slotPoint(0)).toEqual({ x: 125, y: 560 });
    expect(slotPoint(9)).toEqual({ x: 1475, y: 560 });
    expect(slotPoint(10)).toEqual({ x: 125, y: 670 });
    expect(slotPoint(29)).toEqual({ x: 1475, y: 780 });
  });
});
