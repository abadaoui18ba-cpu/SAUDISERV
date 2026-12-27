import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPrintedDocument } from '@/server/csp';

/**
 * A printed document opens in the browser's own viewer, which the pages' security policy can stop. So
 * every route that prints one is known to src/server/csp.ts, and is answered without that policy.
 */
const APP = path.resolve(import.meta.dirname, '../../src/app');

/** What makes a PDF. The export of a month's invoices (invoice-export) is a file to save, not to look at. */
const PRINTS = /from '@\/server\/(?:pdf|documents\/(?!invoice-export)[^']+)'/;

/** The address of a route's folder: without its groups, and something in place of its parameters. */
const addressOf = (file: string) => `/${path.dirname(file).split(path.sep).filter((p) => !/^\(.+\)$/.test(p)).map((p) => p.replace(/^\[.+\]$/, 'x1')).join('/')}`;

const routes = readdirSync(APP, { recursive: true, encoding: 'utf8' }).filter((f) => path.basename(f) === 'route.ts');
const printing = routes.filter((f) => PRINTS.test(readFileSync(path.join(APP, f), 'utf8'))).map(addressOf);

describe('printed documents', () => {
  it('are found where they are', () => {
    expect(printing).toEqual(expect.arrayContaining(['/orders/x1/tag', '/invoices/x1', '/r/x1/x1', '/stock/labels']));
  });

  it.each(printing)('%s opens without the pages’ policy', (address) => {
    expect(isPrintedDocument(address)).toBe(true);
  });
});
