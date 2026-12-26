import { PHOTOS_WARNING, contentsWarning, photosWarning } from './delete-warning';

describe('contentsWarning', () => {
  it('counts the notes of the board, and says nothing of none', () => {
    expect(contentsWarning([[2, 'lesson'], [7, 'exercise'], [3, 'note']]))
      .toBe('Its 2 lessons, 7 exercises and 3 notes will be deleted with it.');
    expect(contentsWarning([[true, 'summary'], [0, 'exercise'], [1, 'note']]))
      .toBe('Its summary and 1 note will be deleted with it.');
    expect(contentsWarning([[2, 'lesson'], [7, 'exercise'], [0, 'note']]))
      .toBe('Its 2 lessons and 7 exercises will be deleted with it.');
    expect(contentsWarning([[false, 'summary'], [0, 'exercise'], [0, 'note']])).toBe('It has no exercises.');
  });
});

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
