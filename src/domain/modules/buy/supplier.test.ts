import { describe, expect, it } from 'vitest';
import { readSupplier, type SupplierInput } from './supplier';

const EMPTY: SupplierInput = { nameAr: '', nameEn: '', person: '', mobile: '', place: '', sells: '', vatNumber: '', iban: '', creditDays: '', language: 'ar', notes: '', active: true };

describe('a supplier as typed', () => {
  it('needs a name and nothing else', () => {
    expect(readSupplier(EMPTY).problems).toEqual({ nameAr: 'required' });
    const { problems, data } = readSupplier({ ...EMPTY, nameAr: '  مستودع   الديرة ' });
    expect(problems).toEqual({});
    expect(data).toEqual({ nameAr: 'مستودع الديرة', nameEn: null, person: null, mobile: null, place: null, sells: null, vatNumber: null, iban: null, creditDays: 0, language: 'ar', notes: null, active: true });
  });

  it('keeps what is typed as it is read back', () => {
    const { problems, data } = readSupplier({
      ...EMPTY, nameAr: 'مؤسسة النجد', mobile: '٠٥٥ ١٢٣ ٤٨٢١', vatNumber: '3000 0000 0000 003', iban: 'sa03 8000 0000 6080 1016 7519', creditDays: '30', language: 'en', notes: 'يوم الخميس\r\n\r\n\r\nمغلق  عصراً',
    });
    expect(problems).toEqual({});
    expect(data).toMatchObject({ mobile: '+966551234821', vatNumber: '300000000000003', iban: 'SA0380000000608010167519', creditDays: 30, language: 'en', notes: 'يوم الخميس\n\nمغلق عصراً' });
    expect(readSupplier({ ...EMPTY, nameAr: 'م', mobile: '+971 50 123 4567' }).data.mobile).toBe('+971501234567');
  });

  it('asks again for what isn’t right', () => {
    const { problems } = readSupplier({ ...EMPTY, nameAr: 'م'.repeat(81), mobile: '123', vatNumber: '12', iban: 'SA04', creditDays: '400', notes: 'x'.repeat(301) });
    expect(problems).toEqual({ nameAr: 'tooLong', mobile: 'invalid', vatNumber: 'invalid', iban: 'invalid', creditDays: 'invalid', notes: 'tooLong' });
    for (const creditDays of ['1.5', '-3', '1e2', 'شهر']) expect(readSupplier({ ...EMPTY, nameAr: 'م', creditDays }).problems).toEqual({ creditDays: 'invalid' });
    expect(readSupplier({ ...EMPTY, nameAr: 'م', creditDays: ' ٤٥ ' })).toMatchObject({ problems: {}, data: { creditDays: 45 } });
  });
});
