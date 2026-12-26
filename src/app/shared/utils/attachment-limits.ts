/**
 * Photo limits and the file name rule on the web side. The server keeps its own copy of the
 * name rule (`common/media/FileNameRule.kt`) and its own limits (`AttachmentLimits.kt`); a
 * change here needs the matching change there.
 */
export const ATTACHMENT_LIMITS = {
  /** Photos one submission may hold. */
  maxPhotos: 5,
  /** Pictures one note or comment on the whiteboard may hold. */
  maxBoardPhotos: 4,
  /** Largest file a student may pick, before it is made smaller. */
  maxPickedBytes: 10 * 1024 * 1024,
  /** Longest side of the JPEG the browser sends. */
  maxEdgePx: 2000,
  jpegQuality: 0.9,
  /** Tried once when the first JPEG comes out over `maxSentBytes`. */
  jpegFallbackQuality: 0.75,
  /** Largest JPEG the browser sends; the server refuses anything bigger. */
  maxSentBytes: 3 * 1024 * 1024,
} as const;

export const ATTACHMENT_MESSAGES = {
  name: 'Only photo files can be uploaded.',
  tooLarge: 'That photo is too large.',
  unreadable: 'This photo could not be opened. Try a JPEG or PNG.',
  tooMany: `You can add up to ${ATTACHMENT_LIMITS.maxPhotos} photos.`,
  tooManyBoard: `You can add up to ${ATTACHMENT_LIMITS.maxBoardPhotos} pictures.`,
} as const;

const PHOTO_ENDINGS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

const PROGRAM_PARTS = new Set([
  'exe', 'com', 'bat', 'cmd', 'msi', 'scr', 'pif', 'cpl', 'dll', 'sys', 'jar', 'apk', 'app',
  'dmg', 'pkg', 'deb', 'rpm', 'iso', 'sh', 'bash', 'zsh', 'ps1', 'psm1', 'vbs', 'vbe', 'js',
  'mjs', 'jse', 'wsf', 'wsh', 'hta', 'lnk', 'reg', 'py', 'pl', 'rb', 'php', 'phtml', 'asp',
  'aspx', 'jsp', 'cgi', 'html', 'htm', 'xhtml', 'svg', 'xml', 'swf',
]);

/**
 * True when `name` is a photo's file name: it ends in a photo ending and no part before
 * that ending is a program or script ending (`a.exe.jpg` fails). Only the text after the
 * last `/` or `\` counts.
 */
export function isAllowedPhotoName(name: string | null | undefined): boolean {
  if (!name) return false;
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const parts = base.toLowerCase().split('.');
  if (parts.length < 2 || parts[0] === '') return false;
  if (!PHOTO_ENDINGS.has(parts[parts.length - 1])) return false;
  return parts.slice(1, -1).every(part => !PROGRAM_PARTS.has(part));
}
