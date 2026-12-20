/**
 * What an uploaded image really is, read from its first bytes: the file name and the type
 * the browser sends can say anything. Only PNG, JPEG and WebP are recognised; never SVG,
 * which can carry script.
 */

export type ImageType = 'png' | 'jpeg' | 'webp';

export const IMAGE_MIME: Record<ImageType, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export const IMAGE_EXTENSION: Record<ImageType, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

export interface ImageInfo {
  type: ImageType;
  width: number;
  height: number;
}

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + ((b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!);
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function png(b: Uint8Array): ImageInfo | null {
  if (b.length < 24 || !PNG_SIGNATURE.every((v, i) => b[i] === v) || ascii(b, 12, 4) !== 'IHDR') return null;
  return { type: 'png', width: u32be(b, 16), height: u32be(b, 20) };
}

/** JPEG: walk the segments to the frame header (SOF), which holds the size. */
function jpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    // markers without a length: TEM and RST0-7
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    // end of image, or the scan began before any frame header
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = u16be(b, i + 2);
    if (length < 2) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 9 > b.length) return null;
      return { type: 'jpeg', height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    i += 2 + length;
  }
  return null;
}

/** WebP: lossy (VP8), lossless (VP8L) or extended (VP8X, e.g. with transparency). */
function webp(b: Uint8Array): ImageInfo | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8 ') {
    // frame tag (3 bytes), start code 9d 01 2a, then 14-bit width and height
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { type: 'webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = (b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)) >>> 0;
    return { type: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    return { type: 'webp', width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  }
  return null;
}

/** The image's type and size in pixels, or null when it is not a PNG, JPEG or WebP image. */
export function imageInfo(bytes: Uint8Array): ImageInfo | null {
  return png(bytes) ?? jpeg(bytes) ?? webp(bytes);
}

/** A shop logo: small enough to store and print, large enough to see. */
export const LOGO = {
  maxBytes: 1024 * 1024,
  /** On each side; a logo bigger than this only costs memory when it is drawn */
  maxPixels: 4000,
  minPixels: 16,
} as const;

export type LogoCheck = { ok: true; image: ImageInfo } | { ok: false; reason: 'empty' | 'tooBig' | 'notImage' | 'dimensions' };

/** Whether these bytes can be a shop's logo. */
export function checkLogo(bytes: Uint8Array): LogoCheck {
  if (bytes.length === 0) return { ok: false, reason: 'empty' };
  if (bytes.length > LOGO.maxBytes) return { ok: false, reason: 'tooBig' };
  const image = imageInfo(bytes);
  if (!image) return { ok: false, reason: 'notImage' };
  const sides = [image.width, image.height];
  if (sides.some((s) => s < LOGO.minPixels || s > LOGO.maxPixels)) return { ok: false, reason: 'dimensions' };
  return { ok: true, image };
}

/** The part of a stored file's key that changes with every upload: its file name without the extension. */
export function logoVersion(key: string): string {
  const name = key.slice(key.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** A picture drawn in the browser and sent with an approval: its type, exact size and weight. */
export interface DrawnSpec {
  types: readonly ImageType[];
  width: number;
  height: number;
  maxBytes: number;
}

/** The customer's signature, drawn with a finger on the signature box (prototype: 640 × 200). */
export const SIGNATURE: DrawnSpec = { types: ['png'], width: 640, height: 200, maxBytes: 200 * 1024 };

/**
 * Pixels of ink a signature needs: a stroke about 30 pixels long. An empty box or a stray tap
 * has fewer; the server counts them (src/server/png.ts).
 */
export const SIGNATURE_MIN_INK = 100;

/**
 * The front view of the approved design, as the customer saw it (half the figure's size). PNG
 * only, like the signature: the server reads its pixels and writes the file again
 * (src/server/png.ts), which it can't do for WebP. At this size a PNG stays under 900 KB.
 */
export const DESIGN_IMAGE: DrawnSpec = { types: ['png'], width: 384, height: 576, maxBytes: 1024 * 1024 };

export type DrawnCheck = { ok: true; image: ImageInfo } | { ok: false; reason: 'empty' | 'tooBig' | 'notImage' | 'dimensions' };

/** Whether these bytes are the drawn picture they claim to be, checked by content. */
export function checkDrawn(bytes: Uint8Array, spec: DrawnSpec): DrawnCheck {
  if (bytes.length === 0) return { ok: false, reason: 'empty' };
  if (bytes.length > spec.maxBytes) return { ok: false, reason: 'tooBig' };
  const image = imageInfo(bytes);
  if (!image || !spec.types.includes(image.type)) return { ok: false, reason: 'notImage' };
  if (image.width !== spec.width || image.height !== spec.height) return { ok: false, reason: 'dimensions' };
  return { ok: true, image };
}
