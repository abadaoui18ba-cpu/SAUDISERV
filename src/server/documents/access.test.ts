import { describe, expect, it } from 'vitest';
import { ROLES } from '@/domain/roles';
import { canPrint } from './access';

describe('canPrint', () => {
  it('lets the counter print both documents, the driver only the tag (no measurements), and the workshop neither yet', () => {
    const printed = Object.fromEntries(ROLES.map((role) => [role, (['tag', 'sheet'] as const).filter((d) => canPrint(role, d))]));
    expect(printed).toEqual({
      owner: ['tag', 'sheet'],
      reception: ['tag', 'sheet'],
      cutter: [],
      tailor: [],
      embroiderer: [],
      finisher: [],
      qc: [],
      driver: ['tag'],
    });
  });
});
