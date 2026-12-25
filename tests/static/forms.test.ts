import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * React resets a form after its action, and a select given its choice as `value` then falls back to
 * its first option while the form still holds the other one: sent again, a deposit paid by mada
 * became cash. A select given it as `defaultValue` keeps it (src/components/forms/ActionForm.tsx).
 */
describe('selects', () => {
  const files = globSync('src/**/*.tsx');

  it('are given their choice as `defaultValue`', () => {
    expect(files.length).toBeGreaterThan(100);
    const refused = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('<select')
        .slice(1)
        .filter((select) => /\svalue=/.test(select.split('<opt')[0]!.split('</select>')[0]!))
        .map(() => file),
    );
    expect(refused).toEqual([]);
  });
});
