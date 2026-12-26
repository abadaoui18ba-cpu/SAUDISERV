import { describe, expect, it } from 'vitest';
import { TEMPLATE_MAX } from '../../messages';
import { GROUPS } from './groups';
import { checkText, fillName, firstName, READY_TEXTS } from './texts';

describe('a campaign’s words', () => {
  it('starts each group with words that can go as they are', () => {
    for (const group of GROUPS) {
      for (const body of Object.values(READY_TEXTS[group].body)) {
        expect(checkText(body)).toEqual({ ok: true, body });
        expect(body).toContain('{name}');
        expect(body.length).toBeLessThan(TEMPLATE_MAX / 2);
      }
    }
  });

  it('knows {name} and no other braces', () => {
    expect(checkText('  أهلاً {name}  \r\n\r\n\r\n مرّ علينا ')).toEqual({ ok: true, body: 'أهلاً {name}\n\nمرّ علينا' });
    expect(checkText('')).toEqual({ ok: false, problem: 'empty' });
    expect(checkText('أهلاً {link}')).toEqual({ ok: false, problem: 'braces' });
    expect(checkText('أهلاً {name')).toEqual({ ok: false, problem: 'braces' });
    expect(checkText('أ'.repeat(TEMPLATE_MAX + 1))).toEqual({ ok: false, problem: 'tooLong' });
  });

  it('calls people by their first name', () => {
    expect(firstName('عبدالله الزهراني')).toBe('عبدالله');
    expect(firstName(' خالد   بن فهد ')).toBe('خالد');
    expect(firstName('أبو محمد الحربي')).toBe('أبو محمد');
    expect(firstName('عبد الله الزهراني')).toBe('عبد الله');
    expect(firstName('م. خالد الحربي')).toBe('خالد');
    expect(firstName('د/ سعود')).toBe('سعود');
    expect(firstName('Abdul Rahman Ali')).toBe('Abdul Rahman');
    expect(firstName('Eng. Khalid Al-Harbi')).toBe('Khalid');
    expect(firstName('محمد')).toBe('محمد');
    expect(firstName('دانة')).toBe('دانة');
    expect(firstName('أحمد علي')).toBe('أحمد');
    expect(firstName('شركة ضيافة نجد', true)).toBe('شركة ضيافة نجد');
  });

  it('puts the name wherever it stands', () => {
    expect(fillName('{name}، أهلاً يا {name}', 'خالد')).toBe('خالد، أهلاً يا خالد');
  });
});
