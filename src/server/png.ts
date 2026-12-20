import 'server-only';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { checkDrawn, type DrawnSpec } from '@/domain/image';

/**
 * Pictures drawn in a browser canvas and sent with an approval (the signature, the design's
 * front view), read strictly and written again here. The shop keeps, shows and prints a PNG
 * this server made from the pixels alone, never the bytes someone sent: a file crafted to trip
 * an image decoder (a browser's, or the Chromium that prints documents) doesn't get through.
 *
 * Reading costs no more than the picture it should be: one header with the expected width and
 * height, 8 bits a channel, not interlaced, every chunk's checksum right, and the compressed
 * pixels may not inflate past their expected size (a file of a few kilobytes can inflate to
 * hundreds of megabytes).
 */

export interface Pixels {
  width: number;
  height: number;
  /** Whether the file had transparency: a signature box must, its ink is what isn't transparent */
  alpha: boolean;
  /** Red, green, blue and alpha, one byte each, pixel after pixel and row after row */
  rgba: Uint8Array;
}

const MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Bytes a pixel for the colour types a canvas writes: grey, RGB, grey with alpha, RGBA. A palette is refused. */
const CHANNELS: Readonly<Partial<Record<number, number>>> = { 0: 1, 2: 3, 4: 2, 6: 4 };

const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + ((b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!);

const CHUNK_NAME = /^[A-Za-z]{4}$/;

/** A chunk the reader must understand: its name starts with a capital letter (PNG specification, 5.4). */
const critical = (type: string) => type.charCodeAt(0) < 0x61;

/** The predictor of a byte from its neighbours: a before it, b above it, c above a (PNG specification, 9). */
function predict(filter: number, a: number, b: number, c: number): number {
  switch (filter) {
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    default:
      return 0;
  }
}

/** The pixels of a PNG of exactly this size; null for anything else, broken or not. */
export function readPng(bytes: Uint8Array, size: { width: number; height: number }): Pixels | null {
  if (bytes.length < MAGIC.length || !MAGIC.equals(bytes.subarray(0, MAGIC.length))) return null;
  let colour = -1;
  /** The compressed pixels must come in one run of IDAT chunks */
  let pixels: 'before' | 'in' | 'after' = 'before';
  const data: Uint8Array[] = [];
  for (let i = MAGIC.length; ; ) {
    if (i + 12 > bytes.length) return null;
    const length = u32(bytes, i);
    const end = i + 12 + length;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    const body = bytes.subarray(i + 8, end - 4);
    if (!CHUNK_NAME.test(type) || crc32(bytes.subarray(i + 4, end - 4)) !== u32(bytes, end - 4)) return null;
    if (colour < 0 && type !== 'IHDR') return null;
    if (pixels === 'in' && type !== 'IDAT') pixels = 'after';
    if (type === 'IHDR') {
      if (colour >= 0 || length !== 13) return null;
      const [depth, kind, compression, filter, interlace] = body.subarray(8, 13);
      if (u32(body, 0) !== size.width || u32(body, 4) !== size.height) return null;
      if (depth !== 8 || CHANNELS[kind!] === undefined || compression !== 0 || filter !== 0 || interlace !== 0) return null;
      colour = kind!;
    } else if (type === 'IDAT') {
      if (pixels === 'after') return null;
      pixels = 'in';
      data.push(body);
    } else if (type === 'IEND') {
      if (length !== 0 || pixels === 'before' || end !== bytes.length) return null;
      break;
    } else if (type === 'PLTE') {
      // A suggested palette for an RGB picture, before its pixels; not needed here.
      if (pixels !== 'before' || (colour !== 2 && colour !== 6)) return null;
    } else if (critical(type)) {
      return null;
    }
    i = end;
  }

  const { width, height } = size;
  const channels = CHANNELS[colour]!;
  const stride = width * channels;
  const expected = height * (stride + 1);
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(data), { maxOutputLength: expected });
  } catch {
    return null;
  }
  if (raw.length !== expected) return null;

  // Undo each row's filter, keeping the row above, and spread the channels to RGBA.
  const rgba = new Uint8Array(width * height * 4);
  let above = new Uint8Array(stride);
  let row = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start]!;
    if (filter > 4) return null;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels]! : 0;
      const c = x >= channels ? above[x - channels]! : 0;
      row[x] = (raw[start + 1 + x]! + predict(filter, a, above[x]!, c)) & 0xff;
    }
    let out = y * width * 4;
    for (let x = 0; x < stride; x += channels, out += 4) {
      const grey = channels < 3;
      rgba[out] = row[x]!;
      rgba[out + 1] = grey ? row[x]! : row[x + 1]!;
      rgba[out + 2] = grey ? row[x]! : row[x + 2]!;
      rgba[out + 3] = channels === 2 ? row[x + 1]! : channels === 4 ? row[x + 3]! : 255;
    }
    [above, row] = [row, above];
  }
  return { width, height, alpha: channels === 2 || channels === 4, rgba };
}

/** A drawn picture of this kind (checked by its header first, which is cheap), read strictly; null otherwise. */
export function readDrawn(bytes: Uint8Array, spec: DrawnSpec): Pixels | null {
  const checked = checkDrawn(bytes, spec);
  return checked.ok && checked.image.type === 'png' ? readPng(bytes, spec) : null;
}

/** Pixels that carry some ink: not fully transparent. */
export function inkPixels(pixels: Pixels): number {
  let ink = 0;
  for (let i = 3; i < pixels.rgba.length; i += 4) if (pixels.rgba[i]! > 0) ink++;
  return ink;
}

function chunk(type: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/**
 * A PNG of these pixels: 8-bit RGBA, each row stored with the filter that leaves the smallest
 * differences (the usual choice of PNG writers), then compressed.
 */
export function writePng(pixels: Pixels): Uint8Array {
  const { width, height, rgba } = pixels;
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  let best = new Uint8Array(stride);
  let trial = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const at = y * stride;
    let chosen = 0;
    let lowest = Infinity;
    for (let filter = 0; filter <= 4; filter++) {
      let cost = 0;
      for (let x = 0; x < stride; x++) {
        const a = x >= 4 ? rgba[at + x - 4]! : 0;
        const b = y > 0 ? rgba[at + x - stride]! : 0;
        const c = y > 0 && x >= 4 ? rgba[at + x - stride - 4]! : 0;
        const v = (rgba[at + x]! - predict(filter, a, b, c)) & 0xff;
        trial[x] = v;
        cost += v < 128 ? v : 256 - v;
      }
      if (cost < lowest) {
        lowest = cost;
        chosen = filter;
        [best, trial] = [trial, best];
      }
    }
    const start = y * (stride + 1);
    raw[start] = chosen;
    raw.set(best, start + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([MAGIC, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
}
