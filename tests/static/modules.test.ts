/**
 * Khayt's business sections stay modules (docs/modules-architecture.md, decision 390): none reaches
 * into another, the base knows none of them, and a page of one can't open without asking whether it
 * works in the shop. A module's files are in a folder of its name in src/domain/modules,
 * src/server/modules and src/components/modules; the files directly in those are the foundation.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isModule, type ModuleName } from '@/domain/modules';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REGISTRY = 'src/server/modules/registry.ts';
/** The worker's own page has no viewer to ask about: its service reads the link and asks whether the section works (decision 450). */
const WORKER_PAGE = 'src/app/w/[token]/', WORKER_SERVICE = 'src/server/modules/team/phone';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** The module a file, or what is imported, belongs to; null for the base and the foundation. */
function moduleOf(file: string): ModuleName | null {
  const name = /^src\/(?:domain|server|components)\/modules\/([^/.]+)(?:\/|$)/.exec(file)?.[1];
  return isModule(name) ? name : null;
}

/** What a file imports from src: static, dynamic, re-exported or required. */
function importsOf(file: string, source: string): { path: string; typeOnly: boolean }[] {
  const found = [...source.matchAll(/(?:\b(import|export)\s+(type\s+)?[^'";]*?\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g)];
  return found.flatMap(([, , type, from = '']) => {
    if (from.startsWith('@/')) return [{ path: `src/${from.slice(2)}`, typeOnly: Boolean(type) }];
    return from.startsWith('.') ? [{ path: path.posix.join(path.posix.dirname(file), from), typeOnly: Boolean(type) }] : [];
  });
}

function offences(file: string, source: string): string[] {
  const own = moduleOf(file);
  return importsOf(file, source).flatMap((i) => {
    const other = moduleOf(i.path);
    if (!other || other === own) return [];
    const port = i.path === `src/server/modules/${other}/port`;
    // The registry holds every port; anyone may name a port's type, and asks for the port with portOf().
    if (port && (file === REGISTRY || i.typeOnly)) return [];
    if (own) return [`${file}: the module "${own}" imports "${other}" (${i.path}); ask its port with portOf()`];
    if (file.startsWith(WORKER_PAGE) && (i.path === WORKER_SERVICE || (i.typeOnly && i.path === 'src/server/modules/team/passkey') || i.path.startsWith('src/components/modules/team/') || i.path.startsWith('src/domain/modules/team/'))) return [];
    if (!file.startsWith('src/app/')) return [`${file}: the base imports the module "${other}" (${i.path})`];
    // Next.js runs a layout's check apart from the page's, so each file asks for itself.
    return new RegExp(`\\b(requireModule|assertModule)\\([^)]*'${other}'`).test(source) ? [] : [`${file}: opens the module "${other}" without requireModule('${other}')`];
  });
}

describe('the modules', () => {
  it('keep to themselves in the whole app', () => {
    const found = files(path.join(ROOT, 'src')).flatMap((f) => offences(path.relative(ROOT, f), readFileSync(f, 'utf8')));
    expect(found).toEqual([]);
  });

  it('are asked about by the worker’s page through its one service, for everything it does', () => {
    const code = readFileSync(path.join(ROOT, `${WORKER_SERVICE}.ts`), 'utf8');
    const parts = code.split(/^export async function /m).slice(1).map((p) => ({ name: /^\w+/.exec(p)?.[0], asks: /\b(asWorker|openPhone|moduleRunning|assertModule)\(/.test(p) }));
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.filter((p) => !p.asks)).toEqual([]);
    expect(offences(`${WORKER_PAGE}page.tsx`, "import { x } from '@/server/modules/team/pay';")).toHaveLength(1);
    expect(offences(`${WORKER_PAGE}page.tsx`, "import { x } from '@/server/modules/stock/rolls';")).toHaveLength(1);
  });

  it('are caught when one reaches into another', () => {
    const inStock = 'src/server/modules/stock/count.ts';
    expect(offences(inStock, "import { x } from '../books/entries';")).toHaveLength(1);
    expect(offences(inStock, "import { x } from '@/domain/modules/books/profit';")).toHaveLength(1);
    expect(offences(inStock, "const x = await import('../books/port');")).toHaveLength(1);
    expect(offences(inStock, "export * from '../books/port';")).toHaveLength(1);
    expect(offences(inStock, "import {\n  a,\n  b,\n} from '@/server/modules/books/port';")).toHaveLength(1);
    expect(offences(inStock, "import type { BooksPort } from '../books/port';\nimport { y } from './rolls';\nimport { portOf } from '../gate';\nimport { withTenant } from '@/server/tenant';")).toEqual([]);
  });

  it('are caught when the base knows one, or a page opens one without asking', () => {
    const line = "import { rolls } from '@/server/modules/stock/rolls';";
    expect(offences('src/server/orders.ts', line)).toHaveLength(1);
    expect(offences('src/worker/main.ts', "import { port } from '@/server/modules/stock/port';")).toHaveLength(1);
    expect(offences('src/server/modules/delivery.ts', "import { port } from './stock/port';")).toHaveLength(1);
    expect(offences(REGISTRY, "import { port } from './stock/port';")).toEqual([]);
    expect(offences('src/app/(shop)/stock/page.tsx', line)).toHaveLength(1);
    expect(offences('src/app/(shop)/stock/page.tsx', `${line}\nawait requireModule('books');`)).toHaveLength(1);
    expect(offences('src/app/(shop)/stock/page.tsx', `${line}\nawait requireModule('stock');`)).toEqual([]);
  });
});
