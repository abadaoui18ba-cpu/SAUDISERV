import { describe, expect, it } from 'vitest';
import { ibanGroups, normalizeIban, normalizeSaudiIban } from './iban';

describe('an IBAN', () => {
  it('is kept when its check digits are right, however it was typed', () => {
    // The format's examples (ISO 13616 registry).
    expect(normalizeSaudiIban('SA03 8000 0000 6080 1016 7519')).toBe('SA0380000000608010167519');
    expect(normalizeSaudiIban('sa03-8000-0000-6080-1016-7519')).toBe('SA0380000000608010167519');
    expect(normalizeSaudiIban('SA٠٣٨٠٠٠٠٠٠٠٦٠٨٠١٠١٦٧٥١٩')).toBe('SA0380000000608010167519');
    expect(normalizeSaudiIban('SA04 8000 0000 6080 1016 7519')).toBeNull();
    expect(normalizeSaudiIban('SA03 8000')).toBeNull();
    expect(ibanGroups('SA0380000000608010167519')).toBe('SA03 8000 0000 6080 1016 7519');
  });

  it('may be of another country, where a shop buys abroad', () => {
    expect(normalizeIban('AE07 0331 2345 6789 0123 456')).toBe('AE070331234567890123456');
    expect(normalizeIban('GB82 WEST 1234 5698 7654 32')).toBe('GB82WEST12345698765432');
    expect(normalizeSaudiIban('GB82 WEST 1234 5698 7654 32')).toBeNull();
    // A Saudi one that is a digit short isn't one of another country's.
    expect(normalizeIban('SA03 8000 0000 6080 1016 751')).toBeNull();
    expect(normalizeIban('AE08 0331 2345 6789 0123 456')).toBeNull();
    expect(normalizeIban('')).toBeNull();
  });
});
