import { describe, expect, it } from 'vitest';
import { readFile, readIdNumber, WORKER_LANGUAGES, type FileInput } from './file';
import { directionOf, LANGUAGE_NAMES, said, WORDS } from './words';

const TODAY = '2026-12-26';
const typed: FileInput = {
  idNumber: '2412345678', iban: '', joinedOn: '2024-03-01', leftOn: '', pay: 'month', basic: '1,500', housing: '', other: '', rate: '', payFrom: '', insurance: 'foreign', attends: true, language: 'ur', leaveLeft: '',
};
const problems = (more: Partial<FileInput>) => readFile({ ...typed, ...more }, TODAY).problems;

describe('a person’s file as typed', () => {
  it('reads it, Arabic digits and all', () => {
    expect(readFile({ ...typed, idNumber: '٢٤١٢٣٤٥٦٧٨', basic: '١٬٥٠٠', leaveLeft: '٤٫٥' }, TODAY)).toEqual({
      problems: {},
      data: { idNumber: '2412345678', iban: null, joinedOn: '2024-03-01', leftOn: null, pay: 'month', basic: 1_500_00, housing: 0, other: 0, rate: null, insurance: 'foreign', attends: true, language: 'ur', leaveLeft: 4.5 },
    });
  });

  it('knows a citizen’s number from a resident’s', () => {
    expect([readIdNumber('1012345678'), readIdNumber('3012345678'), readIdNumber('24123')]).toEqual(['1012345678', null, null]);
    expect(problems({ idNumber: '1012345678' })).toEqual({ idNumber: 'kind' });
    expect(problems({ insurance: 'saudi' })).toEqual({ idNumber: 'kind' });
    expect(problems({ insurance: 'none', idNumber: '1012345678' })).toEqual({});
  });

  it('refuses what it can’t pay by', () => {
    expect(problems({ basic: '' })).toEqual({ basic: 'required' });
    expect(problems({ basic: '', pay: 'piece', rate: '25' })).toEqual({});
    expect(problems({ basic: '', pay: 'piece' })).toEqual({ rate: 'required' });
    for (const rate of ['0', '-3', '5000.01', 'x']) expect(problems({ pay: 'piece', rate }), rate).toEqual({ rate: 'invalid' });
    expect(problems({ basic: '-5' })).toEqual({ basic: 'invalid' });
    expect(problems({ other: '200000' })).toEqual({ other: 'invalid' });
    expect(problems({ pay: 'day', insurance: '' })).toMatchObject({ pay: 'required', insurance: 'required' });
    expect(problems({ iban: 'SA00 1234' })).toEqual({ iban: 'invalid' });
  });

  it('keeps a rate for a piece that was typed while they are paid by the month', () => {
    expect(readFile({ ...typed, pay: 'piece', basic: '', rate: '٢٥٫٥' }, TODAY).data).toMatchObject({ pay: 'piece', basic: 0, rate: 25_50 });
    expect(readFile({ ...typed, rate: '25' }, TODAY)).toMatchObject({ problems: {}, data: { pay: 'month', rate: 25_00 } });
  });

  it('keeps the days in order', () => {
    expect(problems({ joinedOn: '2027-01-01' })).toEqual({ joinedOn: 'future' });
    expect(problems({ leftOn: '2024-02-01' })).toEqual({ leftOn: 'order' });
    expect(problems({ joinedOn: '2024-02-31' })).toEqual({ joinedOn: 'invalid' });
    expect(problems({ leaveLeft: '4.3' })).toEqual({ leaveLeft: 'invalid' });
    expect(problems({ leaveLeft: '4', joinedOn: '' })).toEqual({ joinedOn: 'required' });
  });
});

describe('the worker’s page in their language', () => {
  it('has every word in each language, with the figure where the others have one', () => {
    const keys = Object.keys(WORDS.ar) as (keyof typeof WORDS.ar)[];
    for (const language of WORKER_LANGUAGES) {
      expect(Object.keys(WORDS[language]).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        expect(WORDS[language][key].trim(), `${language}.${key}`).not.toBe('');
        expect(WORDS[language][key].includes('{n}'), `${language}.${key}`).toBe(WORDS.en[key].includes('{n}'));
        expect(WORDS[language][key].includes('{shop}'), `${language}.${key}`).toBe(WORDS.en[key].includes('{shop}'));
      }
      expect(LANGUAGE_NAMES[language]).toBeTruthy();
    }
    expect(said(WORDS.en.far, 240)).toContain('240');
  });

  it('is written from the right in Arabic and Urdu only', () => {
    expect(WORKER_LANGUAGES.map(directionOf)).toEqual(['rtl', 'ltr', 'rtl', 'ltr', 'ltr']);
  });
});
