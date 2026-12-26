import { isShortText } from './short-text';

describe('isShortText', () => {
  it('is 130 characters at most, counted as they are shown', () => {
    expect(isShortText('a'.repeat(130), [])).toBeTrue();
    expect(isShortText('a'.repeat(131), [])).toBeFalse();
    expect(isShortText('🦊'.repeat(130), [])).toBeTrue();
    const an = { id: `usr_${'x'.repeat(40)}`, name: 'An', avatarUrl: null };
    expect(isShortText(`${'a'.repeat(127)}<@${an.id}>`, [an])).toBeTrue();
  });

  it('is two lines at most', () => {
    expect(isShortText('one\ntwo', [])).toBeTrue();
    expect(isShortText('one\n\ntwo', [])).toBeFalse();
  });

  it('is no list, quote or code', () => {
    for (const text of ['- one\n- two', '1. one', '> said', '`code`', '    code']) {
      expect(isShortText(text, [])).withContext(text).toBeFalse();
    }
    expect(isShortText('**Bold** and *thin*', [])).toBeTrue();
  });
});
