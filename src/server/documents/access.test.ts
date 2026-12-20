import { describe, expect, it } from 'vitest';
import { ROLES } from '@/domain/roles';
import { canPrint } from './access';

describe('canPrint', () => {
  it('lets the counter print every document, the driver the tag and the receipt (no measurements), and the workshop none yet', () => {
    const printed = Object.fromEntries(ROLES.map((role) => [role, (['tag', 'sheet', 'receipt'] as const).filter((d) => canPrint(role, d))]));
    expect(printed).toEqual({
      owner: ['tag', 'sheet', 'receipt'],
      reception: ['tag', 'sheet', 'receipt'],
      cutter: [],
      tailor: [],
      embroiderer: [],
      finisher: [],
      qc: [],
      driver: ['tag', 'receipt'],
    });
  });
});
