import { ATTACHMENT_LIMITS } from './attachment-limits';
import { ShrinkImageError, shrinkImage } from './shrink-image';

/** Made on a Mac with `sips -s format heic <320 by 240 png> --out shrink-image.sample.heic`; served to Karma by angular.json's test assets. */
const HEIC_SAMPLE_URL = '/spec-samples/shrink-image.sample.heic';

function canvasOf(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  return canvas;
}

function pngFile(width: number, height: number, name = 'photo.png'): Promise<File> {
  const canvas = canvasOf(width, height, c => {
    c.fillStyle = '#3a7';
    c.fillRect(0, 0, width, height);
    c.fillStyle = '#c33';
    c.fillRect(0, 0, width / 2, height / 2);
  });
  return new Promise(resolve =>
    canvas.toBlob(blob => resolve(new File([blob!], name, { type: 'image/png' })), 'image/png'));
}

async function sizeOf(blob: Blob): Promise<[number, number]> {
  const bitmap = await createImageBitmap(blob);
  const size: [number, number] = [bitmap.width, bitmap.height];
  bitmap.close();
  return size;
}

async function refusal(file: File): Promise<ShrinkImageError> {
  try {
    await shrinkImage(file);
  } catch (e) {
    expect(e).toBeInstanceOf(ShrinkImageError);
    return e as ShrinkImageError;
  }
  fail('shrinkImage resolved; a refusal was expected');
  throw new Error('unreachable');
}

/** Replaces the canvas's JPEG writer with one that answers a blob of the given size for each quality. */
function fakeJpegWriter(sizeFor: (quality: number) => number): number[] {
  const qualities: number[] = [];
  spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake(
    (callback: BlobCallback, _type?: string, quality?: number) => {
      qualities.push(quality!);
      callback(new Blob([new Uint8Array(sizeFor(quality!))], { type: 'image/jpeg' }));
    });
  return qualities;
}

describe('shrinkImage', () => {
  it('brings a 4,000 by 3,000 picture down to 2,000 by 1,500, as a JPEG', async () => {
    const jpeg = await shrinkImage(await pngFile(4000, 3000));
    expect(jpeg.type).toBe('image/jpeg');
    expect(await sizeOf(jpeg)).toEqual([2000, 1500]);
  });

  it('measures the long edge on an upright picture too', async () => {
    const jpeg = await shrinkImage(await pngFile(1500, 3000));
    expect(await sizeOf(jpeg)).toEqual([1000, 2000]);
  });

  it('keeps a 1,000 px picture at its size, never enlarging it', async () => {
    const jpeg = await shrinkImage(await pngFile(1000, 750));
    expect(jpeg.type).toBe('image/jpeg');
    expect(await sizeOf(jpeg)).toEqual([1000, 750]);
  });

  it('writes at quality 0.9 first and closes the picture it opened', async () => {
    const file = await pngFile(300, 200);
    const close = spyOn(ImageBitmap.prototype, 'close').and.callThrough();
    const qualities = fakeJpegWriter(() => 10);
    const jpeg = await shrinkImage(file);
    expect(qualities).toEqual([0.9]);
    expect(jpeg.size).toBe(10);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('tries quality 0.75 when the first JPEG is over 3 MB', async () => {
    const file = await pngFile(300, 200);
    const qualities = fakeJpegWriter(q => (q === 0.9 ? ATTACHMENT_LIMITS.maxSentBytes + 1 : 10));
    const jpeg = await shrinkImage(file);
    expect(qualities).toEqual([0.9, 0.75]);
    expect(jpeg.size).toBe(10);
  });

  it('refuses as too large when the 0.75 JPEG is over 3 MB too, and still closes the picture', async () => {
    const file = await pngFile(300, 200);
    const close = spyOn(ImageBitmap.prototype, 'close').and.callThrough();
    const qualities = fakeJpegWriter(() => ATTACHMENT_LIMITS.maxSentBytes + 1);
    const e = await refusal(file);
    expect(e.reason).toBe('TOO_LARGE');
    expect(e.message).toBe('That photo is too large.');
    expect(qualities).toEqual([0.9, 0.75]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('refuses a name that breaks the name rule before opening anything', async () => {
    const decode = spyOn(window, 'createImageBitmap').and.callThrough();
    for (const name of ['a.exe.jpg', 'notes.pdf', 'a.svg']) {
      const e = await refusal(await pngFile(10, 10, name));
      expect(e.reason).withContext(name).toBe('NAME');
      expect(e.message).toBe('Only photo files can be uploaded.');
    }
    expect(decode).not.toHaveBeenCalled();
  });

  it('refuses a picked file over 10 MB before opening it', async () => {
    const decode = spyOn(window, 'createImageBitmap').and.callThrough();
    const big = new File([new Uint8Array(ATTACHMENT_LIMITS.maxPickedBytes + 1)], 'big.jpg', { type: 'image/jpeg' });
    const e = await refusal(big);
    expect(e.reason).toBe('TOO_LARGE');
    expect(e.message).toBe('That photo is too large.');
    expect(decode).not.toHaveBeenCalled();
  });

  it('refuses a file nothing can open as a picture', async () => {
    const junk = new File([new TextEncoder().encode('not a picture at all')], 'a.png', { type: 'image/png' });
    const e = await refusal(junk);
    expect(e.reason).toBe('UNREADABLE');
    expect(e.message).toBe('This photo could not be opened. Try a JPEG or PNG.');
  });

  it('refuses a .heic file the helper cannot open either', async () => {
    const junk = new File([new TextEncoder().encode('not a picture at all')], 'IMG_0001.HEIC');
    const e = await refusal(junk);
    expect(e.reason).toBe('UNREADABLE');
    expect(e.message).toBe('This photo could not be opened. Try a JPEG or PNG.');
  }, 30_000);

  it('turns a real HEIC, which this browser cannot open by itself, into a JPEG with the helper', async () => {
    const response = await fetch(HEIC_SAMPLE_URL);
    expect(response.ok).withContext(`${HEIC_SAMPLE_URL} is served`).toBeTrue();
    const bytes = await response.blob();
    expect(bytes.size).toBeLessThan(50 * 1024);
    const file = new File([bytes], 'IMG_1234.HEIC', { type: 'image/heic' });

    // The headless browser cannot decode HEIC, so the result below can only come from heic-to.
    await expectAsync(createImageBitmap(file)).toBeRejected();

    const jpeg = await shrinkImage(file);
    expect(jpeg.type).toBe('image/jpeg');
    const head = new Uint8Array(await jpeg.slice(0, 3).arrayBuffer());
    expect([...head]).toEqual([0xff, 0xd8, 0xff]);
    expect(await sizeOf(jpeg)).toEqual([320, 240]);
  }, 30_000);
});
