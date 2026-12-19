import { afterSignInCommands, forgetInvite, rememberInvite } from './pending-invite';

describe('pending invite', () => {
  const KEY = 'pending_invite';
  const TOKEN = 'Abc_123-xyzAbc_123-xyzAbc_123-xyzAbc_123-x';

  beforeEach(() => sessionStorage.removeItem(KEY));
  afterEach(() => sessionStorage.removeItem(KEY));

  it('keeps the token alone in sessionStorage, not localStorage', () => {
    rememberInvite(TOKEN);
    expect(sessionStorage.getItem(KEY)).toBe(TOKEN);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('gives the invite once, then home', () => {
    rememberInvite(TOKEN);
    expect(afterSignInCommands()).toEqual(['/invite', TOKEN]);
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(afterSignInCommands()).toEqual(['/']);
  });

  it('goes home when nothing is remembered', () => {
    expect(afterSignInCommands()).toEqual(['/']);
  });

  it('forgetInvite drops it', () => {
    rememberInvite(TOKEN);
    forgetInvite();
    expect(afterSignInCommands()).toEqual(['/']);
  });

  for (const bad of ['/admin', '//evil.example.com', 'short', 'has space in it aaaaaaaaaa', 'a'.repeat(65), 'abc/def/ghi/jkl/mnopqrstu']) {
    it(`goes home and drops a malformed value: ${bad.slice(0, 20)}`, () => {
      sessionStorage.setItem(KEY, bad);
      expect(afterSignInCommands()).toEqual(['/']);
      expect(sessionStorage.getItem(KEY)).toBeNull();
    });
  }
});
