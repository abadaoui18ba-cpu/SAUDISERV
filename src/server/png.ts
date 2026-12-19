import 'server-only';
import { inflateSync } from 'node:zlib';

/**
 * Reads the pixels of a PNG drawn in a browser canvas (8-bit, with transparency, not
 * interlaced), to count the pixels that carry ink: a signature box sent empty, or with a
 * stray tap, is not a signature. Other PNG layouts return null: they can't be checked here.
 */

const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + ((b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!);

/** Pixels whose alpha is not zero, or null when the PNG isn't 8-bit RGBA or grey with alpha. */
export function pngInkPixels(bytes: Uint8Array): number | null {
  if (bytes.length < 33) return null;
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Uint8Array[] = [];
  let i = 8;
  while (i + 8 <= bytes.length) {
    const length = u32(bytes, i);
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    const body = bytes.subarray(i + 8, i + 8 + length);
    if (body.length !== length) return null;
    if (type === 'IHDR') {
      width = u32(body, 0);
      height = u32(body, 4);
      const [depth, colour, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || interlace !== 0) return null;
      if (colour === 6) channels = 4;
      else if (colour === 4) channels = 2;
      else return null;
    } else if (type === 'IDAT') {
      data.push(body);
    } else if (type === 'IEND') {
      break;
    }
    i += 12 + length;
  }
  if (!width || !height || !channels || !data.length) return null;

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(data));
  } catch {
    return null;
  }
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return null;

  // Undo each row's filter (PNG specification, section 9), keeping the previous row.
  let previous = new Uint8Array(stride);
  let row = new Uint8Array(stride);
  let ink = 0;
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let x = 0; x < stride; x++) {
      const value = raw[start + 1 + x]!;
      const left = x >= channels ? row[x - channels]! : 0;
      const up = previous[x]!;
      const upLeft = x >= channels ? previous[x - channels]! : 0;
      let predictor: number;
      switch (filter) {
        case 0:
          predictor = 0;
          break;
        case 1:
          predictor = left;
          break;
        case 2:
          predictor = up;
          break;
        case 3:
          predictor = (left + up) >> 1;
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          break;
        }
        default:
          return null;
      }
      row[x] = (value + predictor) & 0xff;
    }
    for (let x = channels - 1; x < stride; x += channels) if (row[x]! > 0) ink++;
    [previous, row] = [row, previous];
  }
  return ink;
}
