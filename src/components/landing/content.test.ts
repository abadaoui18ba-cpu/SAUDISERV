import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODULES } from '@/domain/modules';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CORE_PARTS, LANDING_SECTIONS, RAIL, SECTION_PAGES, SECTION_POINTS, sectionShotPath } from './content';
import { frontParts } from '@/components/thobe/spec';
import { COLOURS, BUTTONS, OPTIONS } from '@/domain/catalog';
import { STAGES } from '@/domain/order';
import { FIRST_DESIGN, hasTassel, matchName, namePieces, SEARCH_FIRST, SEARCH_NAMES, SHOW, STAGE_OWNER, TAG_BUTTONS, TAG_COLOURS, TAG_GROUPS, TAG_OPTIONS, tagLook } from './content';

describe('the workshop tag', () => {
  it('offers only codes of the catalog', () => {
    for (const group of TAG_GROUPS) for (const option of TAG_OPTIONS[group]) expect(OPTIONS[group]).toContain(option);
    for (const code of TAG_COLOURS) expect(COLOURS.map((c) => c.code)).toContain(code);
    for (const code of TAG_BUTTONS) expect(BUTTONS.map((b) => b.code)).toContain(code);
  });

  it('shows eight designs made of the tag’s own choices, starting where the tag starts', () => {
    expect(SHOW).toHaveLength(8);
    expect(SHOW[0]).toBe(FIRST_DESIGN);
    for (const design of SHOW) {
      for (const group of TAG_GROUPS) expect(TAG_OPTIONS[group]).toContain(design[group]);
      expect(TAG_COLOURS).toContain(design.colour);
      expect(TAG_BUTTONS).toContain(design.button);
    }
  });

  it('draws the design with the studio’s defaults for the rest', () => {
    const look = tagLook({ ...FIRST_DESIGN, colour: 'B-36', button: 'BT-07' }, 'back');
    expect(look).toMatchObject({ view: 'back', hex: '#27304F', buttonHex: '#C9A24B', monogram: '', pattern: 'plain', cloth: 'jp' });
    expect(look.options).toMatchObject({ collar: 'saudi', placket: 'hidden', cuff: 'kabak', pocket: 'point', side: 'two', hem: 'straight', fit: 'regular', trim: 'none' });
  });

  it('knows the tassel collars have no placket, as the figure draws them', () => {
    expect(hasTassel({ collar: 'emirati' })).toBe(true);
    expect(hasTassel({ collar: 'omani' })).toBe(true);
    expect(hasTassel({ collar: 'saudi' })).toBe(false);
    const omani = tagLook({ ...FIRST_DESIGN, collar: 'omani', placket: 'zip' });
    expect(frontParts(omani.options)).not.toContain('p_zip');
  });
});

describe('the order’s path', () => {
  it('names who has the piece at every stage', () => {
    expect(Object.keys(STAGE_OWNER).sort()).toEqual([...STAGES].sort());
    expect(STAGE_OWNER).toMatchObject({ new: 'reception', cut: 'cutter', sew: 'tailor', qc: 'qc', ready: 'message', done: 'reception' });
  });
});

describe('the search demo', () => {
  it('finds a name however the hamza was typed', () => {
    expect(matchName('أحمد العتيبي', 'احمد')).toEqual([[0, 4]]);
    expect(matchName('إبراهيم الأحمدي', 'احمد')).toEqual([[10, 14]]);
    expect(matchName('آدم الحربي', 'ادم')).toEqual([[0, 3]]);
    expect(matchName('أسامة الغامدي', 'اسامه')).toEqual([[0, 5]]);
    expect(matchName('يحيى الشهري', 'يحيي')).toEqual([[0, 4]]);
  });

  it('needs every typed word, wherever it is', () => {
    expect(matchName('أحمد العتيبي', 'العتيبي احمد')).toEqual([
      [0, 4],
      [5, 12],
    ]);
    expect(matchName('أحمد العتيبي', 'احمد الحربي')).toBeNull();
    expect(matchName('أحمد العتيبي', '   ')).toBeNull();
  });

  it('ignores diacritics in the name and in what is typed, and keeps a mark with its letter', () => {
    expect(matchName('أَحْمَد', 'احمد')).toEqual([[0, 7]]);
    expect(matchName('أحمد', 'أَحْمَد')).toEqual([[0, 4]]);
    expect(matchName('محمدٌ', 'محمد')).toEqual([[0, 5]]);
  });

  it('starts with two of the seven names', () => {
    expect(SEARCH_NAMES.filter((name) => matchName(name, SEARCH_FIRST))).toEqual(['أحمد العتيبي', 'إبراهيم الأحمدي']);
  });

  it('cuts a name into plain and matched pieces', () => {
    expect(namePieces('إبراهيم الأحمدي', matchName('إبراهيم الأحمدي', 'احمد'))).toEqual([
      { text: 'إبراهيم ال', hit: false },
      { text: 'أحمد', hit: true },
      { text: 'ي', hit: false },
    ]);
    expect(namePieces('آدم الحربي', null)).toEqual([{ text: 'آدم الحربي', hit: false }]);
  });
});

describe('Khayt’s sections on the landing page', () => {
  it('shows every section of Khayt, once', () => {
    expect([...LANDING_SECTIONS].sort()).toEqual([...MODULES].sort());
  });

  it('has a capture of each screen, in both languages', () => {
    for (const section of LANDING_SECTIONS) {
      SECTION_PAGES[section].forEach((_, i) => {
        for (const locale of ['ar', 'en'] as const) {
          const file = path.join(process.cwd(), 'public', sectionShotPath(section, i + 1, locale));
          expect(existsSync(file), file).toBe(true);
        }
      });
    }
  });

  it('says of each section its name, five things and its screens’ names, in both languages', () => {
    for (const messages of [ar, en]) {
      const said = messages.landing.sections;
      for (const section of LANDING_SECTIONS) {
        const item = said.items[section];
        expect(item.name && item.line && item.lede).toBeTruthy();
        expect(Object.keys(item.points)).toEqual(SECTION_POINTS.map(String));
        expect(Object.keys(item.views)).toEqual(SECTION_PAGES[section].map((_, i) => String(i + 1)));
      }
      expect(Object.keys(said.core)).toEqual([...CORE_PARTS]);
    }
  });

  it('hangs designs of the show on the rail, each with its own order number', () => {
    expect(RAIL.length).toBeGreaterThan(3);
    for (const { design } of RAIL) expect(SHOW).toContain(design);
    expect(new Set(RAIL.map((r) => r.order)).size).toBe(RAIL.length);
  });
});
