import { feedTime } from './feed-time';

describe('feedTime', () => {
  const at = (y: number, month: number, d: number, h: number, min: number) => new Date(y, month, d, h, min).getTime();
  const now = at(2026, 11, 26, 21, 0);
  const ago = (ms: number) => feedTime(now - ms, now);

  it('counts minutes, then hours, with each edge in its place', () => {
    expect(ago(-5_000)).toBe('Just now');
    expect(ago(59_999)).toBe('Just now');
    expect(ago(60_000)).toBe('1 min');
    expect(ago(3_599_999)).toBe('59 min');
    expect(ago(3_600_000)).toBe('1 h');
    expect(ago(86_399_999)).toBe('23 h');
  });

  it('names yesterday only for the day before', () => {
    expect(ago(86_400_000)).toBe('Yesterday at 9:00 PM');
    expect(feedTime(at(2026, 11, 25, 0, 0), now)).toBe('Yesterday at 12:00 AM');
    expect(feedTime(at(2026, 11, 24, 23, 59), now)).toBe('December 24 at 11:59 PM');
  });

  it('names the year only for another year', () => {
    expect(feedTime(at(2026, 0, 1, 8, 5), now)).toBe('January 1 at 8:05 AM');
    expect(feedTime(at(2025, 11, 31, 8, 5), now)).toBe('December 31, 2025 at 8:05 AM');
  });
});
