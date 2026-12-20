import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * The app's typefaces for printed documents, as data: addresses (the browser that prints them
 * fetches nothing): Inter for Latin text and every number, IBM Plex Sans Arabic for Arabic text,
 * Alexandria for Arabic headings. next.config.ts keeps these files in the standalone server.
 */
const FACES = [
  { family: 'Inter', weight: 400, file: 'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2' },
  { family: 'Inter', weight: 700, file: 'node_modules/@fontsource/inter/files/inter-latin-700-normal.woff2' },
  { family: 'IBM Plex Sans Arabic', weight: 400, file: 'node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2' },
  { family: 'IBM Plex Sans Arabic', weight: 700, file: 'node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2' },
  { family: 'Alexandria', weight: 600, file: 'node_modules/@fontsource/alexandria/files/alexandria-arabic-600-normal.woff2' },
] as const;

export const FONT_FILES: readonly string[] = FACES.map((f) => f.file);

let loaded: Promise<string> | null = null;

/** The @font-face rules, read once per process. */
export function fontFaces(): Promise<string> {
  if (!loaded) {
    const reading = Promise.all(
      FACES.map(async (f) => {
        const data = await readFile(path.join(process.cwd(), f.file));
        return `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:block;src:url(data:font/woff2;base64,${data.toString('base64')}) format('woff2')}`;
      }),
    ).then((rules) => rules.join('\n'));
    loaded = reading;
    // A failed read is tried again by the next document.
    reading.catch(() => {
      if (loaded === reading) loaded = null;
    });
  }
  return loaded;
}
