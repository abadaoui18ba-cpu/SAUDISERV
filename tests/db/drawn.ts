import { crc32, deflateSync } from 'node:zlib';

/**
 * Pictures as the browser draws them for an approval: an RGBA PNG of the signature box and of
 * the design's front view. The tests draw them here instead of in a canvas.
 */
function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

function header(width: number, height: number, colour: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colour;
  return chunk('IHDR', ihdr);
}

/** A PNG of RGBA pixels (colour type 6), or of their RGB part only (colour type 2, no transparency). */
export function rgbaPng(width: number, height: number, pixel: (x: number, y: number) => readonly [number, number, number, number], opts: { opaque?: boolean } = {}): Uint8Array {
  const channels = opts.opaque ? 3 : 4;
  const raw = Buffer.alloc(height * (width * channels + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * channels + 1);
    for (let x = 0; x < width; x++) raw.set(pixel(x, y).slice(0, channels), row + 1 + x * channels);
  }
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      header(width, height, opts.opaque ? 2 : 6),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

/** A PNG with a second header after the first, naming another size: a lax reader takes the second. */
export function withSecondHeader(png: Uint8Array, width: number, height: number): Uint8Array {
  const first = 8 + 25;
  return new Uint8Array(Buffer.concat([png.subarray(0, first), header(width, height, 6), png.subarray(first)]));
}

const INK = [24, 26, 38, 255] as const;
const NONE = [0, 0, 0, 0] as const;

/** A signature: a wavy stroke across the box. Without ink, the empty box; opaque, without transparency. */
export function signaturePng(ink = true, opts: { opaque?: boolean } = {}): Uint8Array {
  return rgbaPng(640, 200, (x, y) => (ink && x > 120 && x < 520 && Math.abs(y - (100 + 30 * Math.sin(x / 25))) < 2 ? INK : NONE), opts);
}

/** The front view of the design: a light figure on a dark ground. */
export function designPng(): Uint8Array {
  return rgbaPng(384, 576, (x, y) => (Math.abs(x - 192) < 70 && y > 60 && y < 540 ? [243, 242, 236, 255] : [30, 26, 22, 255]));
}
