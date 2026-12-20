import { buttonHex, colourHex, isCustomColour, OPTION_GROUPS, threadCode, trimHex, usesTrimColour, type DesignSpec } from '@/domain/catalog';
import { colourName } from './text';

/** A translator of the `studio` or `catalog` messages (typed translators of the namespace fit). */
type AnyT = (key: never) => string;
const say = (t: AnyT, key: string) => t(key as never);

/** Part of a row's value: words, a code read left to right, or text a person typed. */
export interface SpecPart {
  text: string;
  kind: 'words' | 'code' | 'typed';
}

export interface SpecLine {
  term: string;
  /** Colour of the swatch before the value */
  swatch: string | null;
  /** Shown one after the other, separated by " · " */
  parts: SpecPart[];
}

const words = (text: string): SpecPart => ({ text, kind: 'words' });
const code = (text: string): SpecPart => ({ text, kind: 'code' });

/**
 * The design as codes (dzSpecRows): what the customer approves and the workshop reads, on the
 * studio's screens and on the printed workshop sheet. `t` reads `studio`, `tc` reads `catalog`.
 */
export function specLines(t: AnyT, tc: AnyT, spec: DesignSpec, kid: boolean): SpecLine[] {
  const custom = isCustomColour(spec.colour);
  const lines: SpecLine[] = [
    { term: say(t, 'spec.garment'), swatch: null, parts: [words(say(tc, kid ? 'garments.kid_thobe' : 'garments.thobe'))] },
    { term: say(t, 'spec.cloth'), swatch: null, parts: [words(say(tc, `cloths.${spec.cloth}`))] },
    {
      term: say(t, 'spec.colourCode'),
      swatch: colourHex(spec.colour),
      parts: custom ? [code(`${say(t, 'spec.custom')} ${spec.colour}`)] : [code(spec.colour), code(colourHex(spec.colour)), words(colourName(tc, spec.colour))],
    },
    { term: say(t, 'spec.weave'), swatch: null, parts: [words(say(tc, `patterns.${spec.pattern}`))] },
    ...OPTION_GROUPS.map((g) => ({ term: say(tc, `groups.${g}`), swatch: null, parts: [words(say(tc, `options.${g}.${spec.options[g]}`))] })),
    { term: say(t, 'spec.buttons'), swatch: buttonHex(spec.button), parts: [code(spec.button), words(say(tc, `buttons.${spec.button}`))] },
  ];
  if (usesTrimColour(spec)) {
    lines.push({ term: say(t, 'spec.trimColour'), swatch: trimHex(spec.trimColour), parts: [code(spec.trimColour), words(say(tc, `trimColours.${spec.trimColour}`))] });
  }
  lines.push({ term: say(t, 'spec.thread'), swatch: null, parts: [code(threadCode(spec.colour)), words(say(t, 'spec.threadMatched'))] });
  if (spec.monogram) lines.push({ term: say(t, 'spec.monogram'), swatch: null, parts: [{ text: spec.monogram, kind: 'typed' }] });
  return lines;
}
