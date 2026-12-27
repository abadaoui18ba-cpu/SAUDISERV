import { describe, expect, it } from 'vitest';
import type { Measurements } from '@/domain/measurements';
import {
  backButtons,
  backParts,
  basePhoto,
  bodyShape,
  DEFAULT_OPTIONS,
  dimensions,
  frontButtons,
  frontParts,
  imagesOf,
  luminance,
  MEASUREMENT_LOOK,
  PART_POSITION,
  type ThobeOptions,
} from './spec';

const opts = (over: Partial<ThobeOptions>): ThobeOptions => ({ ...DEFAULT_OPTIONS, ...over });

/** The prototype's reference body, in millimetres. */
const REFERENCE: Measurements = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

describe('parts of the thobe photo', () => {
  it('lays the open pointed placket and plain cuffs over the base photo by default', () => {
    expect(basePhoto(MEASUREMENT_LOOK)).toBe('base');
    expect(frontParts(DEFAULT_OPTIONS)).toEqual(['p_open_pt', 'f_plain']);
    expect(imagesOf(MEASUREMENT_LOOK)).toEqual(['base', 'p_open_pt', 'p_open_pt_m', 'f_plain', 'f_plain_m']);
  });

  it('follows the choices as the prototype does', () => {
    expect(frontParts(opts({ placket: 'hidden', ptip: 'square', cuff: 'kabak', pocket: 'square', collar: 'kuwaiti' }))).toEqual([
      'p_hidden_sq',
      'k_square',
      'c_kuwaiti',
    ]);
    // A hidden pointed placket is the base photo's own; zip and square tips are parts.
    expect(frontParts(opts({ placket: 'hidden' }))).toEqual(['f_plain']);
    expect(frontParts(opts({ placket: 'zip', cuff: 'button' }))).toEqual(['p_zip', 'f_button']);
    // Emirati and Omani collars have no placket part; with wide sleeves their photo has its own collar.
    expect(frontParts(opts({ collar: 'emirati', placket: 'zip', cuff: 'wide', pocket: 'none' }))).toEqual(['k_none']);
    expect(basePhoto({ view: 'front', options: opts({ collar: 'omani', cuff: 'wide' }) })).toBe('wide_omani');
    expect(basePhoto({ view: 'front', options: opts({ cuff: 'wide' }) })).toBe('base_wide');
    expect(frontParts(opts({ collar: 'emirati' }))).toEqual(['f_plain', 'c_emirati']);
  });

  it('draws the back from its own photo and parts', () => {
    expect(basePhoto({ view: 'back', options: DEFAULT_OPTIONS })).toBe('back');
    expect(basePhoto({ view: 'back', options: opts({ cuff: 'wide' }) })).toBe('back_wide');
    expect(backParts(opts({ collar: 'stand', cuff: 'button' }))).toEqual(['bk_button', 'bk_stand']);
    expect(backParts(opts({ collar: 'omani', cuff: 'kabak' }))).toEqual(['bk_none']);
  });

  it('has a position for every part the rules can choose', () => {
    const collars = ['saudi', 'kuwaiti', 'qatari', 'stand', 'emirati', 'omani'] as const;
    const cuffs = ['plain', 'button', 'kabak', 'wide'] as const;
    for (const collar of collars) {
      for (const cuff of cuffs) {
        for (const placket of ['open', 'hidden', 'zip'] as const) {
          for (const p of [...frontParts(opts({ collar, cuff, placket })), ...backParts(opts({ collar, cuff }))]) {
            expect(PART_POSITION[p]).toBeDefined();
          }
        }
      }
    }
  });
});

describe('buttons', () => {
  it('puts two on the Saudi collar and four on the open placket', () => {
    expect(frontButtons(DEFAULT_OPTIONS)).toHaveLength(6);
    expect(frontButtons(opts({ placket: 'hidden', cuff: 'kabak' }))).toHaveLength(4);
    expect(frontButtons(opts({ collar: 'emirati', placket: 'open' }))).toHaveLength(0);
    expect(backButtons(opts({ cuff: 'button' }))).toHaveLength(2);
    expect(backButtons(DEFAULT_OPTIONS)).toEqual([]);
  });
});

describe('colour', () => {
  it('measures how light a colour is', () => {
    expect(luminance('#FFFFFF')).toBeCloseTo(1);
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#F3F2EC')).toBeGreaterThan(0.9);
    expect(luminance('#27304F')).toBeLessThan(0.3);
  });
});

describe('the figure follows the person', () => {
  it('keeps the reference size for the reference body or no measurements', () => {
    expect(bodyShape(REFERENCE, DEFAULT_OPTIONS)).toEqual({ width: 1, height: 1, sleeve: 1 });
    expect(bodyShape(null, opts({ fit: 'loose' }))).toEqual({ width: 1.06, height: 1, sleeve: 1 });
  });

  it('is shorter and narrower for a child, within limits', () => {
    const saud: Measurements = { length: 1180, shoulder: 360, sleeve: 480, chest: 780, waist: 720, hip: 800, neck: 320, cuff: 190, hem: 480 };
    const shape = bodyShape(saud, DEFAULT_OPTIONS);
    expect(shape.height).toBeCloseTo(1180 / 1480);
    expect(shape.width).toBeCloseTo((780 / 1120 + 360 / 470) / 2);
    expect(shape.sleeve).toBeCloseTo(480 / 1180 / (620 / 1480));
    const tiny = bodyShape({ ...saud, length: 400, chest: 300, shoulder: 100, sleeve: 300 }, DEFAULT_OPTIONS);
    expect(tiny).toEqual({ width: 0.6, height: 0.6, sleeve: 1.15 });
  });

  it('follows each measure as soon as it is typed, keeping the reference for the others', () => {
    expect(bodyShape({}, DEFAULT_OPTIONS)).toEqual({ width: 1, height: 1, sleeve: 1 });
    // The length alone: shorter, the sleeve in proportion.
    expect(bodyShape({ length: 1180 }, DEFAULT_OPTIONS)).toEqual({ width: 1, height: 1180 / 1480, sleeve: 1 });
    // The shoulder alone sets the width; the chest then joins it.
    expect(bodyShape({ length: 1480, shoulder: 517 }, DEFAULT_OPTIONS).width).toBeCloseTo(1.1);
    expect(bodyShape({ length: 1480, shoulder: 517, chest: 1120 }, DEFAULT_OPTIONS).width).toBeCloseTo(1.05);
    // The sleeve against the length typed, or the reference length before it.
    expect(bodyShape({ sleeve: 682 }, DEFAULT_OPTIONS).sleeve).toBeCloseTo(1.1);
    expect(bodyShape({ length: 1180, sleeve: 480 }, DEFAULT_OPTIONS).sleeve).toBeCloseTo(480 / 1180 / (620 / 1480));
  });

  it('keeps wide sleeves as photographed', () => {
    expect(bodyShape({ ...REFERENCE, sleeve: 700 }, opts({ cuff: 'wide' })).sleeve).toBe(1);
  });

  it('moves the sleeve and cuff lines with the sleeve', () => {
    const plain = dimensions(1);
    const longer = dimensions(1.1);
    const at = (dims: ReturnType<typeof dimensions>, m: string) => dims.find((d) => d.measure === m);
    expect(at(longer, 'chest')).toEqual(at(plain, 'chest'));
    expect(at(longer, 'sleeve')?.y2).toBeCloseTo(0.13 + (0.5 - 0.13) * 1.1);
    expect(at(longer, 'cuff')?.labelY).toBeCloseTo(0.13 + (0.545 - 0.13) * 1.1);
    expect(plain).toHaveLength(9);
  });
});
