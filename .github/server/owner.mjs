// The owner of a shop on a server that gets updated (ci.yml, "Server script, from the live version"):
// before, they sign up and add a customer; after, the browser that was signed in still is, the
// password still signs in elsewhere, the customer is there, and the shop has its 7 free days,
// which were 3 when it signed up (decision 380).
//   node .github/server/owner.mjs before|after <site> <file that keeps the browser's session>
// And someone whose sign-up page was open when the server was updated: they fill it in before, and
// press the button once <signal> is there (decision 370).
//   node .github/server/owner.mjs waiting <site> <signal>
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const [when, site, file] = process.argv.slice(2);
const owner = { name: 'Rehearsal Owner', shopName: 'Rehearsal Thobes', email: 'rehearsal@example.com', password: 'Rehearsal-thobes-26' };
/** Asked for since decision 376: a version from before it has no such field. */
const newer = { mobile: '0509000000' };
const customer = { name: 'Fahad Al-Harbi', mobile: '0509000001' };

const browser = await chromium.launch();
const open = async (options = {}) => (await browser.newContext({ ignoreHTTPSErrors: true, locale: 'en-GB', ...options })).newPage();

/** Fills the form that has these fields (and those of `ifThere` that it has), sends it once `ready`, and waits for the page it leads to. */
async function send(page, fields, ifThere = {}, ready = async () => {}) {
  const form = page.locator('form', { has: page.locator(`[name="${Object.keys(fields)[0]}"]`) }).first();
  for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
  for (const [name, value] of Object.entries(ifThere)) if (await form.locator(`[name="${name}"]`).count()) await form.locator(`[name="${name}"]`).fill(value);
  await ready();
  const from = new URL(page.url()).pathname;
  await form.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => url.pathname !== from, { timeout: 30_000 });
}

async function findsCustomer(page) {
  const answer = await page.goto(`${site}/customers?q=${encodeURIComponent(customer.name)}`);
  assert.equal(answer.status(), 200);
  await page.getByRole('link', { name: customer.name }).first().waitFor({ timeout: 10_000 });
}

try {
  if (when === 'before') {
    const page = await open();
    await page.goto(`${site}/sign-up`);
    await send(page, owner, newer);
    await page.goto(`${site}/customers/new`);
    await send(page, customer);
    await findsCustomer(page);
    await page.context().storageState({ path: file });
    console.log('A shop signed up and added a customer.');
  } else if (when === 'waiting') {
    const page = await open();
    await page.goto(`${site}/sign-up`, { waitUntil: 'networkidle' });
    await send(page, { ...owner, email: 'waiting@example.com' }, newer, async () => {
      console.log('The sign-up page is open.');
      while (!existsSync(file)) await pause(500);
    });
    await page.goto(`${site}/dashboard`);
    await page.getByText(owner.shopName).first().waitFor({ timeout: 10_000 });
    console.log('The sign-up page opened before the update made its shop.');
  } else {
    await findsCustomer(await open({ storageState: file }));
    const page = await open();
    await page.goto(`${site}/sign-in`);
    await send(page, { email: owner.email, password: owner.password });
    await findsCustomer(page);
    const left = await page.getByRole('complementary', { name: /^(Your subscription|اشتراكك)$/ }).innerText({ timeout: 10_000 });
    assert.match(left, /\b7 (days|أيام)/);
    console.log('The owner is still signed in, the password still signs in, the customer is there, and so are 7 free days.');
  }
} finally {
  await browser.close();
}
