/**
 * The landing page's pictures of the product: six screens of the demo shop on the counter computer
 * and its home on the owner's phone (public/landing/shots), and the screens of Khayt's sections
 * (public/landing/sections), in Arabic and English, photographed from the running app. A section
 * this server isn't set up for, or that the demo shop hasn't switched on (e-invoicing), answers
 * "not found": its pictures are then left as they are, and the script says so. Take them again after a change to those screens, on a freshly seeded
 * database (the browser tests leave their customers in the demo shop):
 *
 *   pnpm db:seed && pnpm landing:shots [the app's address, default http://localhost:3000]
 *
 * It signs in as the demo shop's owner the way the browser tests do (a session written straight
 * into the database, e2e/support/db.ts), so it needs DATABASE_OWNER_URL and DEMO_OWNER_MOBILE,
 * and the Chromium the PDFs use (CHROMIUM_PATH, or Playwright's). Each picture is encoded as WebP
 * by that Chromium, so nothing else is needed.
 */
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { LANDING_SECTIONS, PHONE_SHOT, SCREENS, SECTION_PAGES, sectionShotPath, SHOT, shotPath, type Screen } from '@/components/landing/content';
import { LOCALE_COOKIE, LOCALES, THEME_COOKIE, type Locale } from '@/i18n/config';
import { asOwner, DEMO_TENANT_ID, demoOwnerSession } from '../e2e/support/db';

const BASE = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const PUBLIC = path.join(process.cwd(), 'public');
const QUALITY = 0.82;

/** The counter computer's window, and the phone's: the pictures are these at the page's sizes (SHOT, PHONE_SHOT). */
const DESKTOP = { width: 1360, height: 760 };
const PHONE = { width: 390, height: 780 };

/** A part of a screen brought into the window before its picture: the studio's live thobe. */
const IN_VIEW: Partial<Record<Screen, string>> = { studio: '.k-stage' };

/** What each screen shows: the demo shop's busiest examples, looked up so a new seed still fits. */
async function addresses(): Promise<Record<Screen, string>> {
  const picks = await asOwner(async (c) => {
    const one = async (sql: string) => (await c.query<{ id: string }>(sql, [DEMO_TENANT_ID])).rows[0]?.id;
    // The customer with the most measured profiles (a family), the newest design still being made,
    // and the tailor with the most pieces coming.
    const customer = await one(`
      SELECT c.id FROM customers c
       WHERE c.tenant_id = $1 AND c.deleted_at IS NULL
       ORDER BY (SELECT count(*) FROM customer_profiles p
                  WHERE p.tenant_id = c.tenant_id AND p.customer_id = c.id
                    AND EXISTS (SELECT 1 FROM measurement_sets m WHERE m.tenant_id = p.tenant_id AND m.profile_id = p.id)) DESC,
                c.created_at
       LIMIT 1`);
    const design = await one(`
      SELECT d.id FROM designs d
       WHERE d.tenant_id = $1
       ORDER BY CASE d.status WHEN 'draft' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END, d.updated_at DESC
       LIMIT 1`);
    const tailor = await one(`
      SELECT s.id FROM staff s
       WHERE s.tenant_id = $1 AND s.role = 'tailor' AND s.active
       ORDER BY (SELECT count(*) FROM order_items i WHERE i.tenant_id = s.tenant_id AND i.tailor_id = s.id AND i.stage IN ('cut', 'sew')) DESC,
                s.created_at
       LIMIT 1`);
    return { customer, design, tailor };
  });
  if (!picks.customer || !picks.design || !picks.tailor) throw new Error('The demo shop has no customer, design or tailor: run `pnpm db:seed`.');
  return {
    dashboard: '/dashboard',
    orders: '/orders',
    studio: `/studio/${picks.design}`,
    customers: `/customers/${picks.customer}`,
    board: '/board',
    station: `/station?worker=${picks.tailor}`,
  };
}

/** A page this server doesn't have: a section it isn't set up for, or one the demo shop hasn't switched on. */
class NotThere extends Error {}

/** The page as a picture of the window, without the development tools' badge. */
async function photograph(page: Page, address: string, inView?: string): Promise<Buffer> {
  const response = await page.goto(`${BASE}${address}`, { waitUntil: 'networkidle' });
  if (response?.status() === 404) throw new NotThere(address);
  if (!response?.ok()) throw new Error(`${address} answered ${response?.status()}`);
  if (new URL(page.url()).pathname !== new URL(`${BASE}${address}`).pathname) throw new Error(`${address} went to ${page.url()}: is the demo owner signed in?`);
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; } * { caret-color: transparent !important; }' });
  await page.evaluate(() => document.fonts.ready);
  if (inView) await page.locator(inView).first().evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  // The thobe pictures are drawn on canvases once their photos load.
  await page.waitForTimeout(1200);
  return page.screenshot({ type: 'png' });
}

/** PNG to WebP, by the browser's own encoder. */
async function webp(browser: Browser, png: Buffer): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    const url = await page.evaluate(
      async ({ data, quality }) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        return canvas.toDataURL('image/webp', quality);
      },
      { data: png.toString('base64'), quality: QUALITY },
    );
    if (!url.startsWith('data:image/webp;base64,')) throw new Error('This Chromium cannot encode WebP.');
    return Buffer.from(url.slice('data:image/webp;base64,'.length), 'base64');
  } finally {
    await page.close();
  }
}

async function save(browser: Browser, png: Buffer, file: string) {
  const target = path.join(PUBLIC, file);
  const data = await webp(browser, png);
  await writeFile(target, data);
  console.log(`${file}  ${Math.round(data.length / 1024)} KB`);
}

async function main() {
  const pages = await addresses();
  const session = await demoOwnerSession();
  await mkdir(path.join(PUBLIC, 'landing', 'shots'), { recursive: true });
  await mkdir(path.join(PUBLIC, 'landing', 'sections'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const locale of LOCALES) {
      const cookies = (value: Locale) => [
        { name: 'khayt_session', value: session, url: BASE, httpOnly: true, sameSite: 'Lax' as const },
        { name: LOCALE_COOKIE, value, url: BASE },
        { name: THEME_COOKIE, value: 'light', url: BASE },
      ];

      const desktop = await browser.newContext({ viewport: DESKTOP, deviceScaleFactor: SHOT.width / DESKTOP.width, locale, timezoneId: 'Asia/Riyadh' });
      await desktop.addCookies(cookies(locale));
      const page = await desktop.newPage();
      for (const screen of SCREENS) await save(browser, await photograph(page, pages[screen], IN_VIEW[screen]), shotPath(screen, locale));
      for (const section of LANDING_SECTIONS) {
        for (const [i, address] of SECTION_PAGES[section].entries()) {
          try {
            await save(browser, await photograph(page, address), sectionShotPath(section, i + 1, locale));
          } catch (error) {
            if (!(error instanceof NotThere)) throw error;
            console.log(`${sectionShotPath(section, i + 1, locale)}  kept: ${address} isn't there`);
          }
        }
      }
      await desktop.close();

      const phone = await browser.newContext({
        viewport: PHONE,
        deviceScaleFactor: PHONE_SHOT.width / PHONE.width,
        isMobile: true,
        hasTouch: true,
        locale,
        timezoneId: 'Asia/Riyadh',
      });
      await phone.addCookies(cookies(locale));
      await save(browser, await photograph(await phone.newPage(), pages.dashboard), shotPath('phone', locale));
      await phone.close();
    }
  } finally {
    await browser.close();
  }
}

await main();
