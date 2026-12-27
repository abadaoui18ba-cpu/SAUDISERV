import { describe, expect, it } from 'vitest';
import { joined, readSaid, ROLLS_A_CUT, writeSaid } from './said';

describe('what a card showed of a cut', () => {
  it('comes back as it was sent', () => {
    const from = [{ number: 12, cm: 640 }, { number: 14, cm: 320 }];
    expect(writeSaid(from)).toBe('12:640,14:320');
    expect(readSaid(writeSaid(from))).toEqual(from);
  });

  it('is refused when it was changed into something else', () => {
    for (const text of ['', '12', '12:', '12:0', '0:640', '12:-640', '12:640,', '12:640;14:320', '12:6.4', '12:640,x', '1:999999']) expect(readSaid(text), text).toBeNull();
    expect(readSaid(Array.from({ length: ROLLS_A_CUT + 1 }, (_, i) => `${i + 1}:300`).join(','))).toBeNull();
  });

  it('of a big order comes back whole, with a roll for each of its pieces', () => {
    const from = Array.from({ length: ROLLS_A_CUT }, (_, i) => ({ number: i + 1, cm: 320 }));
    expect(readSaid(writeSaid(from))).toEqual(from);
  });

  it('counts a roll named twice once, with both lengths', () => {
    expect(joined([{ number: 3, cm: 300 }, { number: 4, cm: 300 }, { number: 3, cm: 320 }])).toEqual([{ number: 3, cm: 620 }, { number: 4, cm: 300 }]);
    expect(readSaid('3:300,3:300')).toEqual([{ number: 3, cm: 600 }]);
  });
});
