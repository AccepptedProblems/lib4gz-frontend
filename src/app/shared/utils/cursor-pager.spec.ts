import { CursorPager } from './cursor-pager';

describe('CursorPager', () => {
  it('starts on page 1 with no cursor, no next, no previous', () => {
    const p = new CursorPager();
    expect(p.current()).toBeNull();
    expect(p.page()).toBe(1);
    expect(p.hasNext()).toBeFalse();
    expect(p.hasPrevious()).toBeFalse();
  });

  it('goes forward twice and back once with the remembered cursors', () => {
    const p = new CursorPager();
    p.loaded('c2');
    expect(p.hasNext()).toBeTrue();
    p.next();
    expect(p.current()).toBe('c2');
    expect(p.page()).toBe(2);
    p.loaded('c3');
    p.next();
    expect(p.current()).toBe('c3');
    expect(p.page()).toBe(3);
    p.previous();
    expect(p.current()).toBe('c2');
    expect(p.page()).toBe(2);
    expect(p.hasPrevious()).toBeTrue();
    expect(p.hasNext()).toBeTrue();
  });

  it('replaces the stale next cursor when loaded after going back', () => {
    const p = new CursorPager();
    p.loaded('c2');
    p.next();
    p.loaded('c3');
    p.next();
    p.previous();
    p.loaded('c3b');
    p.next();
    expect(p.current()).toBe('c3b');
    p.loaded(null);
    expect(p.hasNext()).toBeFalse();
  });

  it('ignores next without a next cursor and previous on page 1', () => {
    const p = new CursorPager();
    p.next();
    p.previous();
    expect(p.page()).toBe(1);
    p.loaded(null);
    p.next();
    expect(p.page()).toBe(1);
  });

  it('resets to the first page', () => {
    const p = new CursorPager();
    p.loaded('c2');
    p.next();
    p.loaded('c3');
    p.reset();
    expect(p.current()).toBeNull();
    expect(p.page()).toBe(1);
    expect(p.hasNext()).toBeFalse();
    expect(p.hasPrevious()).toBeFalse();
  });
});
