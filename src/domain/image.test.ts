import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDrawn, checkLogo, DESIGN_IMAGE, imageInfo, LOGO, logoVersion, SIGNATURE } from './image';

/** Small images written by a real encoder (Pillow), one per format and variant. */
const fixture = (name: string) => new Uint8Array(readFileSync(path.join(import.meta.dirname, '../../tests/fixtures/images', name)));

describe('imageInfo', () => {
  it.each([
    ['logo-37x23.png', 'png', 37, 23],
    ['logo-37x23.jpg', 'jpeg', 37, 23],
    ['logo-41x19-progressive.jpg', 'jpeg', 41, 19],
    ['logo-37x23-lossy.webp', 'webp', 37, 23],
    ['logo-37x23-lossless.webp', 'webp', 37, 23],
    ['logo-37x23-alpha.webp', 'webp', 37, 23],
    ['wide-5000x16.png', 'png', 5000, 16],
  ])('reads %s', (name, type, width, height) => {
    expect(imageInfo(fixture(name))).toEqual({ type, width, height });
  });

  it('recognises nothing else, whatever the file is called', () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(imageInfo(text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'))).toBeNull();
    expect(imageInfo(text('GIF89a\u0001\u0000\u0001\u0000'))).toBeNull();
    expect(imageInfo(text('%PDF-1.7'))).toBeNull();
    expect(imageInfo(new Uint8Array())).toBeNull();
  });

  it('refuses cut-off and malformed headers instead of guessing', () => {
    const png = fixture('logo-37x23.png');
    expect(imageInfo(png.subarray(0, 20))).toBeNull();
    const jpg = fixture('logo-37x23.jpg');
    expect(imageInfo(jpg.subarray(0, 30))).toBeNull();
    // a scan that starts before any frame header
    expect(imageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0, 0, 0, 0, 0, 0]))).toBeNull();
    const webp = fixture('logo-37x23-lossy.webp').slice();
    webp[23] = 0; // broken VP8 start code
    expect(imageInfo(webp)).toBeNull();
  });
});

describe('checkLogo', () => {
  it('accepts a PNG, JPEG or WebP image', () => {
    expect(checkLogo(fixture('logo-37x23.png'))).toEqual({ ok: true, image: { type: 'png', width: 37, height: 23 } });
    expect(checkLogo(fixture('logo-37x23-alpha.webp')).ok).toBe(true);
  });

  it('refuses an empty file, a file over 1 MB and anything that is not one of those images', () => {
    expect(checkLogo(new Uint8Array())).toEqual({ ok: false, reason: 'empty' });
    const big = new Uint8Array(LOGO.maxBytes + 1);
    big.set(fixture('logo-37x23.png'));
    expect(checkLogo(big)).toEqual({ ok: false, reason: 'tooBig' });
    expect(checkLogo(new TextEncoder().encode('<svg></svg>'))).toEqual({ ok: false, reason: 'notImage' });
  });

  it('refuses images too large or too small to use as a logo', () => {
    expect(checkLogo(fixture('wide-5000x16.png'))).toEqual({ ok: false, reason: 'dimensions' });
    const tiny = fixture('logo-37x23.png').slice();
    tiny[19] = 8; // width 8 px
    expect(checkLogo(tiny)).toEqual({ ok: false, reason: 'dimensions' });
  });
});

describe('logoVersion', () => {
  it('is the file name of the stored key, which is new for every upload', () => {
    expect(logoVersion('shops/a1/logo/0193f0aa-7c1e-7000-8000-00000000abcd.png')).toBe('0193f0aa-7c1e-7000-8000-00000000abcd');
    expect(logoVersion('plain')).toBe('plain');
  });
});

/** The start of a PNG of the given size: enough for the checks, which read the header. */
function pngHeader(width: number, height: number, length = 64): Uint8Array {
  const b = new Uint8Array(length);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

describe('checkDrawn', () => {
  it('accepts a signature of the signature box', () => {
    expect(checkDrawn(pngHeader(640, 200), SIGNATURE)).toEqual({ ok: true, image: { type: 'png', width: 640, height: 200 } });
  });

  it('refuses anything else as a signature', () => {
    expect(checkDrawn(new Uint8Array(), SIGNATURE)).toEqual({ ok: false, reason: 'empty' });
    expect(checkDrawn(pngHeader(640, 201), SIGNATURE)).toEqual({ ok: false, reason: 'dimensions' });
    expect(checkDrawn(pngHeader(640, 200, SIGNATURE.maxBytes + 1), SIGNATURE)).toEqual({ ok: false, reason: 'tooBig' });
    expect(checkDrawn(fixture('logo-37x23-lossless.webp'), SIGNATURE)).toEqual({ ok: false, reason: 'notImage' });
  });

  it('accepts the picture of a design as a PNG of its size, and nothing else', () => {
    expect(checkDrawn(pngHeader(384, 576), DESIGN_IMAGE).ok).toBe(true);
    expect(checkDrawn(pngHeader(768, 1152), DESIGN_IMAGE)).toEqual({ ok: false, reason: 'dimensions' });
    expect(checkDrawn(fixture('logo-37x23-lossy.webp'), DESIGN_IMAGE)).toEqual({ ok: false, reason: 'notImage' });
  });

  it('keeps a PNG of the design under its weight limit, even stored without compression', () => {
    // 4 bytes a pixel and a filter byte a row, plus deflate's 5 bytes for each block of at most 64 KB
    const raw = DESIGN_IMAGE.height * (DESIGN_IMAGE.width * 4 + 1);
    expect(raw + Math.ceil(raw / 65_535) * 5 + 100).toBeLessThan(DESIGN_IMAGE.maxBytes);
  });
});
