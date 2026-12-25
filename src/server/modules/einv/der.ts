/** The little of DER that a certificate request and a certificate need: no library reads or writes ZATCA's fields. */

export const TAG = { integer: 0x02, bits: 0x03, octets: 0x04, oid: 0x06, utf8: 0x0c, printable: 0x13, utcTime: 0x17, generalizedTime: 0x18, sequence: 0x30, set: 0x31 } as const;

export function der(tag: number, ...content: Uint8Array[]): Buffer {
  const body = Buffer.concat(content);
  const n = body.length;
  const length = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 0xff] : [0x83, n >> 16, (n >> 8) & 0xff, n & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
}

export const sequence = (...content: Uint8Array[]) => der(TAG.sequence, ...content);
export const set = (...content: Uint8Array[]) => der(TAG.set, ...content);
export const bitString = (bytes: Uint8Array) => der(TAG.bits, Buffer.from([0]), bytes);
export const utf8 = (text: string) => der(TAG.utf8, Buffer.from(text, 'utf8'));
export const printable = (text: string) => der(TAG.printable, Buffer.from(text, 'ascii'));
/** An element of the structure's own, numbered (`[n]`). */
export const context = (n: number, ...content: Uint8Array[]) => der(0xa0 | n, ...content);

export function oid(dotted: string): Buffer {
  const [first = 0, second = 0, ...rest] = dotted.split('.').map(Number);
  const bytes = [first * 40 + second, ...rest].flatMap((n) => {
    const out = [n & 0x7f];
    for (let v = Math.floor(n / 128); v > 0; v = Math.floor(v / 128)) out.unshift((v & 0x7f) | 0x80);
    return out;
  });
  return der(TAG.oid, Buffer.from(bytes));
}

export interface DerNode {
  tag: number;
  /** The whole element, its tag and length too */
  whole: Buffer;
  content: Buffer;
}

/** The elements in a stretch of DER, one after the other; throws when it isn't DER. */
export function readDer(bytes: Buffer): DerNode[] {
  const nodes: DerNode[] = [];
  let at = 0;
  while (at < bytes.length) {
    const tag = bytes[at]!;
    let length = bytes[at + 1] ?? -1;
    let start = at + 2;
    if (length > 0x80) {
      const count = length & 0x7f;
      if (count > 4 || start + count > bytes.length) throw new Error('Not DER: a bad length');
      length = bytes.readUIntBE(start, count);
      start += count;
    } else if (length < 0 || length === 0x80) {
      throw new Error('Not DER: a bad length');
    }
    const end = start + length;
    if (end > bytes.length) throw new Error('Not DER: cut short');
    nodes.push({ tag, whole: bytes.subarray(at, end), content: bytes.subarray(start, end) });
    at = end;
  }
  return nodes;
}

export function readOid(content: Buffer): string {
  const numbers: number[] = [];
  let value = 0;
  for (const b of content) {
    value = value * 128 + (b & 0x7f);
    if (!(b & 0x80)) {
      numbers.push(value);
      value = 0;
    }
  }
  const first = numbers.shift() ?? 0;
  const top = Math.min(2, Math.floor(first / 40));
  return [top, first - top * 40, ...numbers].join('.');
}
