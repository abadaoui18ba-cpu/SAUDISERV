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

export function rgbaPng(width: number, height: number, pixel: (x: number, y: number) => readonly [number, number, number, number]): Uint8Array {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

const INK = [24, 26, 38, 255] as const;
const NONE = [0, 0, 0, 0] as const;

/** A signature: a wavy stroke across the box. Without ink, the empty box. */
export function signaturePng(ink = true): Uint8Array {
  return rgbaPng(640, 200, (x, y) => (ink && x > 120 && x < 520 && Math.abs(y - (100 + 30 * Math.sin(x / 25))) < 2 ? INK : NONE));
}

/** The front view of the design: a light figure on a dark ground. */
export function designPng(): Uint8Array {
  return rgbaPng(384, 576, (x, y) => (Math.abs(x - 192) < 70 && y > 60 && y < 540 ? [243, 242, 236, 255] : [30, 26, 22, 255]));
}
