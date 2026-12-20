import 'server-only';
import { chromium, type Browser } from 'playwright-core';
import { env } from './env';

/**
 * PDFs from HTML with headless Chromium (brief section 4), which joins Arabic letters as the
 * browser does. One browser per server process, started by the first document and closed after
 * a quiet spell. Each document opens in its own context where every request is refused: a
 * document shows only what its HTML carries (fonts and pictures as data: addresses).
 *
 * The browser runs no script of the document and sees none of this process's secrets (its
 * environment holds only what it needs to run and find fonts). Chromium's own sandbox is off:
 * it needs user namespaces, which containers usually refuse. What it renders is our escaped
 * HTML, our fonts, the shop's logo and pictures this server wrote itself (src/server/png.ts).
 *
 * CHROMIUM_PATH names a system Chromium (the Docker image installs one); without it, the browser
 * Playwright installed is used (`pnpm exec playwright install chromium`).
 */

/** A4 pages, or a receipt-printer roll of this width with the height of the content. */
export type Paper = { kind: 'a4' } | { kind: 'roll'; widthMm: number };

const TIMEOUT_MS = 20_000;

/** What the browser may see of this process's environment: never the database address, AUTH_SECRET or storage keys. */
const BROWSER_ENV = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'TZ', 'FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_RUNTIME_DIR'] as const;

export function browserEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(BROWSER_ENV.flatMap((name) => (from[name] ? [[name, from[name]]] : [])));
}
const CLOSE_AFTER_MS = 5 * 60_000;
const AT_ONCE = 2;
const PX_PER_MM = 96 / 25.4;

interface State {
  browser: Promise<Browser> | null;
  timer: ReturnType<typeof setTimeout> | null;
  running: number;
  queue: (() => void)[];
}

// Kept on globalThis so the development server's reloads share one browser.
const holder = globalThis as typeof globalThis & { khaytPdf?: State };
const state: State = (holder.khaytPdf ??= { browser: null, timer: null, running: 0, queue: [] });

function browser(): Promise<Browser> {
  if (state.browser) return state.browser;
  const started = chromium.launch({
    executablePath: env().CHROMIUM_PATH,
    env: browserEnv(),
    // Docker gives containers a small /dev/shm.
    args: ['--disable-dev-shm-usage'],
    timeout: TIMEOUT_MS,
  });
  state.browser = started;
  started.then(
    (b) =>
      b.on('disconnected', () => {
        if (state.browser === started) state.browser = null;
      }),
    () => {
      if (state.browser === started) state.browser = null;
    },
  );
  return started;
}

function closeLater() {
  if (state.timer) clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    state.timer = null;
    if (state.running > 0 || !state.browser) return;
    const closing = state.browser;
    state.browser = null;
    closing.then((b) => b.close()).catch(() => undefined);
  }, CLOSE_AFTER_MS);
  state.timer.unref?.();
}

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  while (state.running >= AT_ONCE) await new Promise<void>((resolve) => state.queue.push(resolve));
  state.running++;
  try {
    return await work();
  } finally {
    state.running--;
    state.queue.shift()?.();
    closeLater();
  }
}

/** Prints a complete HTML document (no scripts, nothing to fetch) to PDF. */
export function renderPdf(source: string, paper: Paper): Promise<Uint8Array> {
  return inTurn(async () => {
    const width = paper.kind === 'roll' ? Math.round(paper.widthMm * PX_PER_MM) : 794;
    const context = await (await browser()).newContext({ viewport: { width, height: 1123 }, javaScriptEnabled: false });
    try {
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(TIMEOUT_MS);
      await page.emulateMedia({ media: 'print' });
      await page.setContent(source, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      if (paper.kind === 'a4') return await page.pdf({ preferCSSPageSize: true, printBackground: true });
      // A roll is cut where the content ends: one page as tall as the document.
      const height = await page.evaluate(() => Math.ceil(document.documentElement.getBoundingClientRect().height));
      return await page.pdf({ width: `${paper.widthMm}mm`, height: `${height + 2}px`, printBackground: true });
    } finally {
      await context.close().catch(() => undefined);
    }
  });
}
