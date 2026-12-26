import { ATTACHMENT_LIMITS, ATTACHMENT_MESSAGES, isAllowedPhotoName } from './attachment-limits';

describe('isAllowedPhotoName (the name rule, kept the same on the server)', () => {
  const passes = ['a.jpg', 'IMG_1234.HEIC', 'Screenshot 2026-12-17 at 10.30.45.png', '../../a.jpg'];
  const refusedForAProgramPart = ['a.exe.jpg', 'a.JS.png', 'a.php.heic', 'a.html.webp'];
  const refusedOtherwise: (string | null | undefined)[] = [
    'a.exe', 'a.svg', 'a.gif', 'a.jpg.exe', 'a', '.jpg', '', null, undefined,
  ];

  for (const name of passes) {
    it(`passes ${JSON.stringify(name)}`, () => expect(isAllowedPhotoName(name)).toBeTrue());
  }
  for (const name of [...refusedForAProgramPart, ...refusedOtherwise]) {
    it(`refuses ${JSON.stringify(name)}`, () => expect(isAllowedPhotoName(name)).toBeFalse());
  }

  it('takes only the text after the last slash or backslash', () => {
    expect(isAllowedPhotoName('C:\\Users\\x.exe\\photo.jpeg')).toBeTrue();
    expect(isAllowedPhotoName('folder.jpg/')).toBeFalse();
  });

  it('accepts every photo ending in any case', () => {
    for (const ending of ['jpg', 'JPEG', 'Png', 'webp', 'heic', 'HEIF']) {
      expect(isAllowedPhotoName(`photo.${ending}`)).withContext(ending).toBeTrue();
    }
  });
});

describe('ATTACHMENT_LIMITS', () => {
  it('keeps the numbers of the plan', () => {
    expect(ATTACHMENT_LIMITS).toEqual({
      maxPhotos: 5,
      maxBoardPhotos: 4,
      maxPickedBytes: 10 * 1024 * 1024,
      maxEdgePx: 2000,
      jpegQuality: 0.9,
      jpegFallbackQuality: 0.75,
      maxSentBytes: 3 * 1024 * 1024,
    });
    expect(ATTACHMENT_MESSAGES.tooMany).toBe('You can add up to 5 photos.');
  });
});
