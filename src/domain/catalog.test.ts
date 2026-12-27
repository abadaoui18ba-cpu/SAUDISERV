import { describe, expect, it } from 'vitest';
import { formatMoney } from '@/i18n/format';
import {
  applyPreset,
  checkSpec,
  CLOTHS,
  COLOURS,
  defaultSpec,
  designPrice,
  EMPTY_CATALOG,
  emptyLists,
  key,
  keysOf,
  matchingPreset,
  normalizeHex,
  normalizeMonogram,
  OPTION_GROUPS,
  OPTIONS,
  parsePrice,
  parseSpec,
  PRESETS,
  presetOffered,
  priceInput,
  PRICED_KEYS,
  sameSpec,
  specFields,
  SWITCHABLE_KEYS,
  threadCode,
  type DesignSpec,
  type ShopCatalog,
} from './catalog';

const SAR = (n: number) => n * 100;

/** The prototype's prices (studio.js), as the demo shop has them. */
const DEMO: ShopCatalog = {
  vat: true,
  thobe: SAR(280),
  kidThobe: SAR(170),
  prices: {
    'collar.qatari': SAR(10),
    'collar.emirati': SAR(15),
    'collar.omani': SAR(15),
    'placket.hidden': SAR(15),
    'placket.zip': SAR(10),
    'cuff.kabak': SAR(25),
    'side.phone': SAR(10),
    'trim.tone': SAR(60),
    'trim.contrast': SAR(40),
    'cloth.sw': SAR(140),
    'cloth.sat': SAR(60),
    'cloth.wl': SAR(120),
    'cloth.ln': SAR(90),
    'pattern.stripe': SAR(15),
    'pattern.twill': SAR(15),
    monogram: SAR(20),
  },
  off: [],
};

/** D-201 of the prototype: hidden placket with a square end, cufflinks, slim, KH. */
const D201: DesignSpec = {
  cloth: 'jp',
  colour: 'W-02',
  pattern: 'plain',
  options: { collar: 'saudi', placket: 'hidden', ptip: 'square', cuff: 'kabak', pocket: 'point', side: 'two', hem: 'straight', fit: 'slim', trim: 'none' },
  button: 'BT-01',
  trimColour: 'Z-01',
  monogram: 'KH',
};

const fields = specFields;

describe('the catalog', () => {
  it('has presets made only of real options, cloths and colours', () => {
    for (const p of PRESETS) {
      for (const [g, o] of Object.entries(p.options)) {
        expect(OPTION_GROUPS).toContain(g);
        expect(OPTIONS[g as keyof typeof OPTIONS]).toContain(o);
      }
      if (p.cloth) expect(CLOTHS).toContain(p.cloth);
      if (p.colour) expect(COLOURS.map((c) => c.code)).toContain(p.colour);
    }
  });

  it('names every choice once', () => {
    expect(new Set(SWITCHABLE_KEYS).size).toBe(SWITCHABLE_KEYS.length);
    expect(PRICED_KEYS.every((k) => SWITCHABLE_KEYS.includes(k))).toBe(true);
  });

  it('starts a design as the prototype does', () => {
    expect(defaultSpec(EMPTY_CATALOG)).toEqual({
      cloth: 'jp',
      colour: 'W-02',
      pattern: 'plain',
      options: { collar: 'saudi', placket: 'open', ptip: 'point', cuff: 'plain', pocket: 'point', side: 'two', hem: 'straight', fit: 'regular', trim: 'none' },
      button: 'BT-01',
      trimColour: 'Z-01',
      monogram: '',
    });
  });

  it('starts with the first choice the shop offers when a default is switched off', () => {
    const spec = defaultSpec({ ...EMPTY_CATALOG, off: [key.cloth('jp'), key.colour('W-02'), key.option('collar', 'saudi'), key.button('BT-01')] });
    expect(spec.cloth).toBe('sw');
    expect(spec.colour).toBe('W-01');
    expect(spec.options.collar).toBe('stand');
    expect(spec.button).toBe('BT-02');
  });

  it('finds lists the shop switched off entirely', () => {
    expect(emptyLists([])).toEqual([]);
    expect(emptyLists(keysOf('collar'))).toEqual(['collar']);
    expect(emptyLists([...keysOf('colour'), key.cloth('jp')])).toEqual(['colour']);
  });
});

describe('the price of a design (rule 4)', () => {
  it('adds the thobe, the extras of the options and the monogram', () => {
    const price = designPrice(D201, DEMO, false);
    expect(price?.lines).toEqual([
      { kind: 'garment', garment: 'thobe', amount: SAR(280) },
      { kind: 'option', group: 'placket', option: 'hidden', amount: SAR(15) },
      { kind: 'option', group: 'cuff', option: 'kabak', amount: SAR(25) },
      { kind: 'monogram', text: 'KH', amount: SAR(20) },
    ]);
    expect(price?.total).toBe(SAR(340));
  });

  it('adds the cloth and the weave', () => {
    const price = designPrice({ ...D201, cloth: 'sw', pattern: 'stripe', monogram: '' }, DEMO, false);
    expect(price?.lines.map((l) => l.kind)).toEqual(['garment', 'cloth', 'option', 'option', 'pattern']);
    expect(price?.total).toBe(SAR(280 + 140 + 15 + 25 + 15));
  });

  it("charges a child the boy's thobe, or the thobe when the shop has no boy's price", () => {
    expect(designPrice(D201, DEMO, true)?.lines[0]).toEqual({ kind: 'garment', garment: 'kid_thobe', amount: SAR(170) });
    expect(designPrice(D201, { ...DEMO, kidThobe: null }, true)?.lines[0]).toEqual({ kind: 'garment', garment: 'thobe', amount: SAR(280) });
  });

  it('has no price until the shop sets the thobe price', () => {
    expect(designPrice(D201, EMPTY_CATALOG, false)).toBeNull();
  });

  it('adds nothing for choices without an extra, and for letters the shop gives free', () => {
    const price = designPrice(D201, { ...EMPTY_CATALOG, thobe: SAR(200) }, false);
    expect(price).toEqual({ lines: [{ kind: 'garment', garment: 'thobe', amount: SAR(200) }], total: SAR(200) });
  });
});

describe('checking a design from the studio', () => {
  it('accepts a design made of offered choices', () => {
    expect(checkSpec(fields(D201), DEMO)).toEqual({ ok: true, spec: D201 });
  });

  it('refuses codes that are not in the catalog', () => {
    const check = checkSpec({ ...fields(D201), collar: 'mandarin', cloth: 'silk' }, DEMO);
    expect(check).toEqual({ ok: false, problems: { collar: 'unknown', cloth: 'unknown' } });
  });

  it('refuses choices the shop switched off', () => {
    const check = checkSpec(fields(D201), { ...DEMO, off: [key.option('cuff', 'kabak'), key.colour('W-02'), key.monogram] });
    expect(check).toEqual({ ok: false, problems: { cuff: 'notOffered', colour: 'notOffered', monogram: 'notOffered' } });
  });

  it('needs the trim colour on offer only with contrast piping', () => {
    const off = { ...DEMO, off: [key.trimColour('Z-01')] };
    expect(checkSpec(fields(D201), off).ok).toBe(true);
    const piped = { ...fields(D201), trim: 'contrast' };
    expect(checkSpec(piped, off)).toEqual({ ok: false, problems: { trimColour: 'notOffered' } });
  });

  it('takes a colour the customer brought as a hex code', () => {
    const check = checkSpec({ ...fields(D201), colour: '3f5b4a' }, DEMO);
    expect(check.ok && check.spec.colour).toBe('#3F5B4A');
    expect(checkSpec({ ...fields(D201), colour: '#12345' }, DEMO)).toEqual({ ok: false, problems: { colour: 'colour' } });
  });

  it('refuses letters that cannot be embroidered', () => {
    expect(checkSpec({ ...fields(D201), monogram: 'ABCDE' }, DEMO)).toEqual({ ok: false, problems: { monogram: 'monogram' } });
  });
});

describe('presets', () => {
  it('apply their options, cloth and colour, and the design then shows their name', () => {
    const winter = PRESETS.find((p) => p.code === 'winter');
    if (!winter) throw new Error('no winter preset');
    const spec = applyPreset(defaultSpec(EMPTY_CATALOG), winter);
    expect(spec.cloth).toBe('wl');
    expect(spec.colour).toBe('G-26');
    expect(spec.options.placket).toBe('hidden');
    expect(matchingPreset(spec)?.code).toBe('winter');
  });

  it('stop naming the design once a choice differs', () => {
    const formal = PRESETS.find((p) => p.code === 'formal');
    if (!formal) throw new Error('no formal preset');
    const spec = applyPreset(defaultSpec(EMPTY_CATALOG), formal);
    expect(matchingPreset(spec)?.code).toBe('formal');
    expect(matchingPreset({ ...spec, options: { ...spec.options, cuff: 'button' } })).toBeNull();
  });

  it('are hidden when the shop switched off the preset or one of its choices', () => {
    const qatari = PRESETS.find((p) => p.code === 'qatari');
    if (!qatari) throw new Error('no qatari preset');
    expect(presetOffered(DEMO, qatari)).toBe(true);
    expect(presetOffered({ ...DEMO, off: [key.preset('qatari')] }, qatari)).toBe(false);
    expect(presetOffered({ ...DEMO, off: [key.cloth('sat')] }, qatari)).toBe(false);
    expect(presetOffered({ ...DEMO, off: [key.option('collar', 'qatari')] }, qatari)).toBe(false);
  });
});

describe('colours, letters and prices as typed', () => {
  it('reads hex colours', () => {
    expect(normalizeHex('#3f5b4a')).toBe('#3F5B4A');
    expect(normalizeHex(' 3F5B4A ')).toBe('#3F5B4A');
    expect(normalizeHex('#٣F5B4A')).toBe('#3F5B4A');
    expect(normalizeHex('#3F5B4')).toBeNull();
    expect(normalizeHex('navy')).toBeNull();
  });

  it('reads embroidered letters', () => {
    expect(normalizeMonogram(' kh ')).toBe('KH');
    expect(normalizeMonogram('م.ع')).toBe('م.ع');
    expect(normalizeMonogram('A B')).toBe('A B');
    expect(normalizeMonogram('')).toBe('');
    expect(normalizeMonogram('ABCDE')).toBeNull();
    expect(normalizeMonogram('<b>')).toBeNull();
    expect(normalizeMonogram('مُ')).toBeNull();
  });

  it('reads prices in riyals', () => {
    expect(parsePrice('280')).toBe(28_000);
    expect(parsePrice('15.5')).toBe(1_550);
    expect(parsePrice('15,50')).toBe(1_550);
    expect(parsePrice('٢٨٠')).toBe(28_000);
    expect(parsePrice('١٥٫٥')).toBe(1_550);
    expect(parsePrice('0')).toBe(0);
    expect(parsePrice('-5')).toBeNull();
    expect(parsePrice('1,200.50')).toBeNull();
    expect(parsePrice('15.555')).toBeNull();
    expect(priceInput(1_550)).toBe('15.5');
    expect(priceInput(28_000)).toBe('280');
  });

  it('shows money as the prototype does', () => {
    expect(formatMoney(28_000, 'ar')).toBe('280 ر.س');
    expect(formatMoney(124_000, 'en')).toBe('SAR 1,240');
    expect(formatMoney(1_550, 'en')).toBe('SAR 15.50');
  });

  it('matches the thread to the cloth', () => {
    expect(threadCode('W-02')).toBe('T-W-02');
    expect(threadCode('#3F5B4A')).toBe('T-MATCH');
  });
});

describe('stored designs', () => {
  it('read back as they were written', () => {
    expect(parseSpec(JSON.parse(JSON.stringify(D201)))).toEqual(D201);
    expect(sameSpec(D201, { ...D201, options: { ...D201.options } })).toBe(true);
    expect(sameSpec(D201, { ...D201, monogram: '' })).toBe(false);
  });

  it('are refused when they are not designs', () => {
    expect(parseSpec(null)).toBeNull();
    expect(parseSpec({ ...D201, cloth: 'silk' })).toBeNull();
    expect(parseSpec({ ...D201, options: { ...D201.options, fit: 'baggy' } })).toBeNull();
  });
});
