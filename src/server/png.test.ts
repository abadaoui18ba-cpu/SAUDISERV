import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DESIGN_IMAGE, SIGNATURE } from '@/domain/image';
import { inkPixels, readDrawn, readPng, writePng } from './png';

const MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, body: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

function header(width: number, height: number, opts: { colour?: number; depth?: number; interlace?: number } = {}): Buffer {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(width, 0);
  b.writeUInt32BE(height, 4);
  b[8] = opts.depth ?? 8;
  b[9] = opts.colour ?? 6;
  b[12] = opts.interlace ?? 0;
  return chunk('IHDR', b);
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** The filtered rows of a picture, every row stored with one filter type. */
function filtered(width: number, height: number, pixel: (x: number, y: number) => number[], colour: number, filter: number): Buffer {
  const channels = CHANNELS[colour]!;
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
      const a = x >= channels ? row[x - channels]! : 0;
      const b = prev[x]!;
      const c = x >= channels ? prev[x - channels]! : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      raw.push((row[x]! - [0, a, b, (a + b) >> 1, paeth][filter]!) & 0xff);
    }
  });
  return Buffer.from(raw);
}

/** A PNG with the given pixels: one IDAT chunk unless told otherwise. */
function png(width: number, height: number, pixel: (x: number, y: number) => number[], opts: { colour?: number; filter?: number } = {}): Buffer {
  const colour = opts.colour ?? 6;
  const data = deflateSync(filtered(width, height, pixel, colour, opts.filter ?? 0));
  return Buffer.concat([MAGIC, header(width, height, { colour }), chunk('IDAT', data), chunk('IEND', new Uint8Array())]);
}

/** A dark stroke 50 pixels long and 3 high, on a transparent box. */
const stroke = (x: number, y: number) => (x >= 20 && x < 70 && y >= 40 && y < 43 ? [20, 24, 40, 255] : [0, 0, 0, 0]);
const SIZE = { width: 640, height: 200 };

describe('reading a drawn PNG', () => {
  it('gives the pixels, whatever filter the browser used', () => {
    for (const filter of [0, 1, 2, 3, 4]) {
      const read = readPng(png(640, 200, stroke, { filter }), SIZE);
      expect(read, `filter ${filter}`).not.toBeNull();
      expect(inkPixels(read!), `filter ${filter}`).toBe(150);
      expect([...read!.rgba.subarray((40 * 640 + 20) * 4, (40 * 640 + 21) * 4)]).toEqual([20, 24, 40, 255]);
    }
  });

  it('finds no ink in an empty box, and counts half-transparent edges', () => {
    expect(inkPixels(readPng(png(640, 200, () => [0, 0, 0, 0]), SIZE)!)).toBe(0);
    expect(inkPixels(readPng(png(10, 10, (x, y) => (x === 3 && y === 3 ? [0, 0, 0, 1] : [0, 0, 0, 0])), { width: 10, height: 10 })!)).toBe(1);
  });

  it('reads grey, RGB and grey with transparency as RGBA, and says which had transparency', () => {
    const size = { width: 30, height: 10 };
    const grey = readPng(png(30, 10, (x) => [x * 8], { colour: 0, filter: 1 }), size)!;
    expect(grey.alpha).toBe(false);
    expect([...grey.rgba.subarray(4 * 5, 4 * 6)]).toEqual([40, 40, 40, 255]);
    const rgb = readPng(png(30, 10, () => [10, 20, 30], { colour: 2, filter: 4 }), size)!;
    expect(rgb.alpha).toBe(false);
    expect([...rgb.rgba.subarray(0, 4)]).toEqual([10, 20, 30, 255]);
    const greyAlpha = readPng(png(30, 10, (x) => (x < 5 ? [0, 255] : [0, 0]), { colour: 4, filter: 3 }), size)!;
    expect(greyAlpha.alpha).toBe(true);
    expect(inkPixels(greyAlpha)).toBe(50);
  });

  it('skips notes (ancillary chunks) and a suggested palette', () => {
    const plain = png(640, 200, stroke);
    const idat = plain.indexOf('IDAT') - 4;
    const notes = Buffer.concat([chunk('pHYs', Buffer.alloc(9)), chunk('PLTE', Buffer.from([0, 0, 0])), chunk('tEXt', Buffer.from('Software\0canvas'))]);
    const withNotes = Buffer.concat([plain.subarray(0, idat), notes, plain.subarray(idat)]);
    expect(inkPixels(readPng(withNotes, SIZE)!)).toBe(150);
  });

  it('refuses another size, or a second header that changes it', () => {
    const good = png(640, 200, stroke);
    expect(readPng(good, { width: 640, height: 201 })).toBeNull();
    // A second IHDR after the first used to override the size the first had promised.
    const second = Buffer.concat([good.subarray(0, 33), header(50_000_000, 1), good.subarray(33)]);
    expect(readPng(second, SIZE)).toBeNull();
    const late = Buffer.concat([MAGIC, chunk('tEXt', Buffer.from('a\0b')), good.subarray(8)]);
    expect(readPng(late, SIZE)).toBeNull();
  });

  it('refuses compressed pixels that inflate past the picture, without inflating them', () => {
    // 50 MB of zeros compress to about 50 KB: under the signature's 200 KB, far past its 512 KB of pixels.
    const bomb = Buffer.concat([MAGIC, header(640, 200), chunk('IDAT', deflateSync(Buffer.alloc(50_000_000))), chunk('IEND', new Uint8Array())]);
    expect(bomb.length).toBeLessThan(SIGNATURE.maxBytes);
    const before = process.memoryUsage().arrayBuffers;
    expect(readPng(bomb, SIZE)).toBeNull();
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(10_000_000);
    const short = Buffer.concat([MAGIC, header(640, 200), chunk('IDAT', deflateSync(Buffer.alloc(1000))), chunk('IEND', new Uint8Array())]);
    expect(readPng(short, SIZE)).toBeNull();
  });

  it('refuses layouts a canvas does not write', () => {
    const pixels = deflateSync(filtered(640, 200, stroke, 6, 0));
    const build = (head: Buffer) => Buffer.concat([MAGIC, head, chunk('IDAT', pixels), chunk('IEND', new Uint8Array())]);
    expect(readPng(build(header(640, 200)), SIZE)).not.toBeNull();
    expect(readPng(build(header(640, 200, { depth: 16 })), SIZE)).toBeNull();
    expect(readPng(build(header(640, 200, { interlace: 1 })), SIZE)).toBeNull();
    expect(readPng(build(header(640, 200, { colour: 3 })), SIZE)).toBeNull();
  });

  it('refuses broken files: checksums, truncation, data after the end, pixels split by a note, unknown filters or critical chunks', () => {
    const good = png(640, 200, stroke);
    const flipped = Buffer.from(good);
    flipped[good.indexOf('IDAT') + 10]! ^= 0xff;
    expect(readPng(flipped, SIZE)).toBeNull();
    expect(readPng(good.subarray(0, good.length - 1), SIZE)).toBeNull();
    expect(readPng(good.subarray(0, 60), SIZE)).toBeNull();
    expect(readPng(Buffer.concat([good, Buffer.from([0])]), SIZE)).toBeNull();
    expect(readPng(new Uint8Array([1, 2, 3]), SIZE)).toBeNull();

    const data = deflateSync(filtered(640, 200, stroke, 6, 0));
    const half = Math.floor(data.length / 2);
    const end = chunk('IEND', new Uint8Array());
    const split = (between: Buffer[]) => Buffer.concat([MAGIC, header(640, 200), chunk('IDAT', data.subarray(0, half)), ...between, chunk('IDAT', data.subarray(half)), end]);
    expect(readPng(split([]), SIZE)).not.toBeNull();
    expect(readPng(split([chunk('tEXt', Buffer.from('a\0b'))]), SIZE)).toBeNull();
    expect(readPng(Buffer.concat([MAGIC, header(640, 200), chunk('ABCD', Buffer.alloc(1)), chunk('IDAT', data), end]), SIZE)).toBeNull();

    const raw = filtered(640, 200, stroke, 6, 0);
    raw[0] = 5;
    expect(readPng(Buffer.concat([MAGIC, header(640, 200), chunk('IDAT', deflateSync(raw)), end]), SIZE)).toBeNull();
  });

  it('reads a drawn picture only when its header is the kind asked for', () => {
    expect(readDrawn(png(640, 200, stroke), SIGNATURE)).not.toBeNull();
    expect(readDrawn(png(640, 200, stroke), DESIGN_IMAGE)).toBeNull();
    expect(readDrawn(new Uint8Array(), SIGNATURE)).toBeNull();
  });
});

describe('writing a PNG again', () => {
  it('keeps every pixel, and its output reads back', () => {
    const picture = (x: number, y: number) => [(x * 3) & 0xff, (y * 5) & 0xff, (x ^ y) & 0xff, x % 7 === 0 ? 0 : 255];
    const read = readPng(png(384, 576, picture, { filter: 2 }), DESIGN_IMAGE)!;
    const written = writePng(read);
    expect(Buffer.from(written.subarray(0, 8)).equals(MAGIC)).toBe(true);
    const again = readPng(written, DESIGN_IMAGE)!;
    expect(again.alpha).toBe(true);
    expect(Buffer.from(again.rgba).equals(Buffer.from(read.rgba))).toBe(true);
    expect(readDrawn(written, DESIGN_IMAGE)).not.toBeNull();
  });

  it('writes an opaque picture with transparency, and the same bytes for the same pixels', () => {
    const read = readPng(png(30, 10, () => [10, 20, 30], { colour: 2 }), { width: 30, height: 10 })!;
    const again = readPng(writePng(read), { width: 30, height: 10 })!;
    expect(again.alpha).toBe(true);
    expect([...again.rgba.subarray(0, 4)]).toEqual([10, 20, 30, 255]);
    expect(Buffer.from(writePng(read)).equals(Buffer.from(writePng(read)))).toBe(true);
  });

  it('chooses filters that keep a smooth picture small', () => {
    const smooth = readPng(png(384, 576, (x, y) => [x % 256, y % 256, 128, 255]), DESIGN_IMAGE)!;
    const unfiltered = deflateSync(filtered(384, 576, (x, y) => [x % 256, y % 256, 128, 255], 6, 0)).length;
    expect(writePng(smooth).length).toBeLessThan(unfiltered);
  });
});
