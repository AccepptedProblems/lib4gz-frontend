import { apart, fits, isValidCentre, slideInward } from './board-geometry';

describe('board geometry', () => {
  it('takes a centre on each edge and none past it', () => {
    for (const spot of [{ x: 120, y: 120 }, { x: 1880, y: 1380 }, { x: 120, y: 1380 }, { x: 1880, y: 120 }]) {
      expect(isValidCentre(spot)).withContext(JSON.stringify(spot)).toBeTrue();
    }
    for (const spot of [{ x: 119, y: 500 }, { x: 1881, y: 500 }, { x: 500, y: 119 }, { x: 500, y: 1381 }, { x: 500.5, y: 500 }]) {
      expect(isValidCentre(spot)).withContext(JSON.stringify(spot)).toBeFalse();
    }
  });

  it('calls notes exactly 260 apart apart, and 259 apart touching', () => {
    const a = { x: 500, y: 500 };
    expect(apart(a, { x: 760, y: 500 })).toBeTrue();
    expect(apart(a, { x: 500, y: 240 })).toBeTrue();
    expect(apart(a, { x: 759, y: 500 })).toBeFalse();
    expect(apart(a, { x: 500, y: 759 })).toBeFalse();
    expect(apart(a, { x: 759, y: 759 })).toBeFalse();
    expect(apart(a, { x: 759, y: 760 })).toBeTrue();
  });

  it('fits a spot only when it is on the board and apart from every note', () => {
    const notes = [{ x: 500, y: 500 }, { x: 1020, y: 500 }];
    expect(fits({ x: 760, y: 500 }, notes)).toBeTrue();
    expect(fits({ x: 761, y: 500 }, notes)).toBeFalse();
    expect(fits({ x: 100, y: 1000 }, notes)).toBeFalse();
  });

  it('slides a click near the edge inward and rounds it', () => {
    expect(slideInward({ x: 3, y: 1499 })).toEqual({ x: 120, y: 1380 });
    expect(slideInward({ x: 1999, y: -5 })).toEqual({ x: 1880, y: 120 });
    expect(slideInward({ x: 500.4, y: 700.6 })).toEqual({ x: 500, y: 701 });
  });
});
