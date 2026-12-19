import { PHOTOS_WARNING, photosWarning } from './delete-warning';

describe('photosWarning', () => {
  it('uses the exact words', () => {
    expect(PHOTOS_WARNING).toBe('Any photos students uploaded will be deleted for good.');
  });

  it('shows for any count above 0 or unknown, and hides while loading and for 0', () => {
    expect(photosWarning(3)).toBe(PHOTOS_WARNING);
    expect(photosWarning('unknown')).toBe(PHOTOS_WARNING);
    expect(photosWarning('loading')).toBe('');
    expect(photosWarning(0)).toBe('');
  });
});
