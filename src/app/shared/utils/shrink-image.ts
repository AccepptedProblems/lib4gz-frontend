import { ATTACHMENT_LIMITS, ATTACHMENT_MESSAGES, isAllowedPhotoName } from './attachment-limits';

/** Why a picked photo was refused. The names match the server's refusal reasons. */
export type ShrinkRefusal = 'NAME' | 'TOO_LARGE' | 'UNREADABLE';

/** A refused photo. `message` is written for a person and can be shown as it is. */
export class ShrinkImageError extends Error {
  constructor(readonly reason: ShrinkRefusal, message: string) {
    super(message);
    this.name = 'ShrinkImageError';
  }
}

const REFUSAL_TEXT: Record<ShrinkRefusal, string> = {
  NAME: ATTACHMENT_MESSAGES.name,
  TOO_LARGE: ATTACHMENT_MESSAGES.tooLarge,
  UNREADABLE: ATTACHMENT_MESSAGES.unreadable,
};

function refuse(reason: ShrinkRefusal): ShrinkImageError {
  return new ShrinkImageError(reason, REFUSAL_TEXT[reason]);
}

/**
 * Turns a picked photo into the JPEG the server accepts: long edge at most 2,000 px (never
 * enlarged), quality 0.9, or 0.75 when that comes out over 3 MB. Rejects with a
 * `ShrinkImageError`. A HEIC the browser cannot open is converted by `heic-to`, which is
 * loaded only then, in a chunk of its own. The picked file itself is never changed.
 */
export async function shrinkImage(file: File): Promise<Blob> {
  if (!isAllowedPhotoName(file.name)) throw refuse('NAME');
  if (file.size > ATTACHMENT_LIMITS.maxPickedBytes) throw refuse('TOO_LARGE');

  const bitmap = await decode(file);
  try {
    return await drawAsJpeg(bitmap);
  } finally {
    bitmap.close();
  }
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    if (!/\.(heic|heif)$/i.test(file.name)) throw refuse('UNREADABLE');
  }
  let jpeg: Blob;
  try {
    const { heicTo } = await import('heic-to');
    jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: ATTACHMENT_LIMITS.jpegQuality });
  } catch {
    throw refuse('UNREADABLE');
  }
  try {
    return await createImageBitmap(jpeg, { imageOrientation: 'from-image' });
  } catch {
    throw refuse('UNREADABLE');
  }
}

async function drawAsJpeg(bitmap: ImageBitmap): Promise<Blob> {
  const scale = Math.min(1, ATTACHMENT_LIMITS.maxEdgePx / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  try {
    const context = canvas.getContext('2d');
    if (!context) throw refuse('UNREADABLE');
    // A JPEG has no transparency: a see-through PNG would otherwise turn black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [ATTACHMENT_LIMITS.jpegQuality, ATTACHMENT_LIMITS.jpegFallbackQuality]) {
      const jpeg = await toJpeg(canvas, quality);
      if (jpeg.size <= ATTACHMENT_LIMITS.maxSentBytes) return jpeg;
    }
    throw refuse('TOO_LARGE');
  } finally {
    // Frees the canvas memory at once; Safari on a phone runs out of canvas memory otherwise.
    canvas.width = 0;
    canvas.height = 0;
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(refuse('UNREADABLE'))),
      'image/jpeg',
      quality
    )
  );
}
