import { C } from '../constants';
import { gameFonts } from '../testing/fonts';

const BASES = 'aăâeêioôơuưy';
const MARKS = ['', '\u0300', '\u0301', '\u0309', '\u0303', '\u0323'];
const LOWER = [...BASES].flatMap(b => MARKS.map(m => (b + m).normalize('NFC'))).join('') + 'đ';
const LETTERS = [...new Set(LOWER + LOWER.toUpperCase())];

/** The letter's pixels, drawn from `family` with `fallback` behind it. */
function pixels(letter: string, family: string, fallback: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 80;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.font = `600 40px "${family}", ${fallback}`;
  pen.fillText(letter, 12, 56);
  return pen.getImageData(0, 0, 80, 80).data.join();
}

describe('the game\'s typefaces', () => {
  beforeAll(async () => { await gameFonts(); });

  for (const { family } of [C.ui.font, C.ui.read]) {
    it(`${family} has every Vietnamese letter itself, none from a fallback`, () => {
      expect(LETTERS.length).toBe(146);
      const missing = LETTERS.filter(l => pixels(l, family, 'serif') !== pixels(l, family, 'monospace'));
      expect(missing).toEqual([]);
      expect(pixels('ệ', 'No Such Face', 'serif')).withContext('the check can fail').not.toBe(pixels('ệ', 'No Such Face', 'monospace'));
    });

    it(`${family} draws each accented letter differently`, () => {
      expect(new Set(LETTERS.map(l => pixels(l, family, 'serif'))).size).toBe(LETTERS.length);
    });
  }
});
