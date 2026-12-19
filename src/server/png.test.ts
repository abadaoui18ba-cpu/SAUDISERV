import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pngInkPixels } from './png';

function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** A PNG with the given pixels, every row stored with one filter type. */
function png(width: number, height: number, pixel: (x: number, y: number) => number[], opts: { filter?: number; colour?: number } = {}): Uint8Array {
  const colour = opts.colour ?? 6;
  const channels = colour === 6 ? 4 : colour === 4 ? 2 : 3;
  const filter = opts.filter ?? 0;
  const stride = width * channels;
  const rows: number[][] = [];
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) row.push(...pixel(x, y).slice(0, channels));
    rows.push(row);
  }
  const raw: number[] = [];
  rows.forEach((row, y) => {
    const prev = y > 0 ? rows[y - 1]! : new Array<number>(stride).fill(0);
    raw.push(filter);
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? row[x - channels]! : 0;
      const up = prev[x]!;
      const upLeft = x >= channels ? prev[x - channels]! : 0;
      const p = left + up - upLeft;
      const paeth = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - upLeft) ? left : Math.abs(p - up) <= Math.abs(p - upLeft) ? up : upLeft;
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter]!;
      raw.push((row[x]! - predictor) & 0xff);
    }
  });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colour;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from(raw))),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** A dark stroke 50 pixels long and 3 high, on a transparent box. */
const stroke = (x: number, y: number) => (x >= 20 && x < 70 && y >= 40 && y < 43 ? [20, 24, 40, 255] : [0, 0, 0, 0]);

describe('ink in a drawn PNG', () => {
  it('finds none in an empty signature box', () => {
    expect(pngInkPixels(png(640, 200, () => [0, 0, 0, 0]))).toBe(0);
  });

  it('counts the pixels of a stroke, whatever filter the browser used', () => {
    for (const filter of [0, 1, 2, 3, 4]) expect(pngInkPixels(png(640, 200, stroke, { filter })), `filter ${filter}`).toBe(150);
  });

  it('counts half-transparent edges as ink', () => {
    expect(pngInkPixels(png(10, 10, (x, y) => (x === 3 && y === 3 ? [0, 0, 0, 1] : [0, 0, 0, 0])))).toBe(1);
  });

  it('reads grey with transparency too', () => {
    expect(pngInkPixels(png(30, 10, (x) => (x < 5 ? [0, 255] : [0, 0]), { colour: 4, filter: 1 }))).toBe(50);
  });

  it('cannot tell for a PNG without transparency, or a broken one', () => {
    expect(pngInkPixels(png(10, 10, () => [255, 255, 255], { colour: 2 }))).toBeNull();
    const broken = png(640, 200, stroke);
    expect(pngInkPixels(broken.subarray(0, 60))).toBeNull();
    expect(pngInkPixels(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
