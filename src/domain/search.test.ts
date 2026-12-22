import { describe, expect, it } from 'vitest';
import { nameKey, parseCustomerQuery, searchKey } from './search';

describe('Arabic names match however they were typed (rule 13)', () => {
  it.each([
    ['أحمد', 'احمد'],
    ['إبراهيم', 'ابراهيم'],
    ['آل سعود', 'ال سعود'],
    ['فاطمة', 'فاطمه'],
    ['مصطفى', 'مصطفي'],
    ['مُحَمَّد', 'محمد'],
    ['عبدالــله', 'عبدالله'],
    ['علی', 'علي'],
    ['کمال', 'كمال'],
    ['  خالد   الحربي ', 'خالد الحربي'],
    ['Khalid AL-Harbi', 'khalid al harbi'],
    ['رقم ٤٨٢١', 'رقم 4821'],
  ])('%s reads as %s', (typed, key) => {
    expect(searchKey(typed)).toBe(key);
  });

  it('gives the same key to the spellings of one name', () => {
    const spellings = ['عبدالله الزهراني', 'عبداللّه الزهرانى', 'عبدالله الزّهراني'];
    expect(new Set(spellings.map(searchKey)).size).toBe(1);
    expect(searchKey('نورة القحطاني')).toBe(searchKey('نوره القحطانى'));
    expect(searchKey('أسامة')).toBe(searchKey('اسامه'));
  });

  it('finds a name whose words were written joined, or apart, or with a hyphen', () => {
    const found = (typed: string, name: string) => {
      const query = parseCustomerQuery(typed);
      return query.kind === 'name' && query.words.every((w) => nameKey(name).includes(w));
    };
    for (const typed of ['عبدالله', 'عبد الله', 'عبدالله القحطاني', 'القحطاني عبد الله']) {
      expect(found(typed, 'عبد الله القحطاني'), typed).toBe(true);
      expect(found(typed, 'عبدالله القحطاني'), typed).toBe(true);
    }
    for (const typed of ['Alharbi', 'al harbi', 'Al-Harbi', 'khalid alharbi']) expect(found(typed, 'Khalid Al-Harbi'), typed).toBe(true);
    expect(found('أبوصالح', 'أبو صالح')).toBe(true);
    expect(found('عبدالرحمن', 'عبد الله القحطاني')).toBe(false);
    expect(nameKey('خالد')).toBe('خالد');
    expect(nameKey('')).toBe('');
  });
});

describe('what was typed in the search box', () => {
  it('opens on a whole mobile number in any common form', () => {
    for (const typed of ['0551234821', '055 123 4821', '+966551234821', '٠٥٥١٢٣٤٨٢١', '00966551234821']) {
      expect(parseCustomerQuery(typed)).toEqual({ kind: 'mobile', mobile: '+966551234821' });
    }
  });

  it('searches inside numbers for part of one, without the local or international prefix', () => {
    expect(parseCustomerQuery('4821')).toEqual({ kind: 'digits', digits: '4821' });
    expect(parseCustomerQuery('055123')).toEqual({ kind: 'digits', digits: '55123' });
    expect(parseCustomerQuery('+9665512')).toEqual({ kind: 'digits', digits: '9665512' });
    expect(parseCustomerQuery('009665512')).toEqual({ kind: 'digits', digits: '9665512' });
  });

  it('shows everyone for an empty box or too few digits', () => {
    expect(parseCustomerQuery('')).toEqual({ kind: 'all' });
    expect(parseCustomerQuery('   ')).toEqual({ kind: 'all' });
    expect(parseCustomerQuery('05')).toEqual({ kind: 'all' });
  });

  it('splits a name into words, each reduced the same way as the names', () => {
    expect(parseCustomerQuery('خالد  حربى')).toEqual({ kind: 'name', words: ['خالد', 'حربي'] });
    expect(parseCustomerQuery('Abu Saleh')).toEqual({ kind: 'name', words: ['abu', 'saleh'] });
  });
});
