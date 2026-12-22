// The owner of a shop on a server that gets updated (ci.yml, "Server script, from the live version"):
// before, they sign up and add a customer; after, the browser that was signed in still is, the
// password still signs in elsewhere, and the customer is there.
//   node .github/server/owner.mjs before|after <site> <file that keeps the browser's session>
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const [when, site, session] = process.argv.slice(2);
const owner = { name: 'Rehearsal Owner', shopName: 'Rehearsal Thobes', email: 'rehearsal@example.com', password: 'Rehearsal-thobes-26' };
// Without a hyphen, which the search of versions before 22 December 2026 takes as it is typed.
const customer = { name: 'Fahad Al Harbi', mobile: '0509000001' };

const browser = await chromium.launch();
const open = async (options = {}) => (await browser.newContext({ ignoreHTTPSErrors: true, locale: 'en-GB', ...options })).newPage();

/** Fills the form that has these fields, sends it, and waits for the page it leads to. */
async function send(page, fields) {
  const form = page.locator('form', { has: page.locator(`[name="${Object.keys(fields)[0]}"]`) }).first();
  for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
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
    await send(page, owner);
    await page.goto(`${site}/customers/new`);
    await send(page, customer);
    await findsCustomer(page);
    await page.context().storageState({ path: session });
    console.log('A shop signed up and added a customer.');
  } else {
    await findsCustomer(await open({ storageState: session }));
    const page = await open();
    await page.goto(`${site}/sign-in`);
    await send(page, { email: owner.email, password: owner.password });
    await findsCustomer(page);
    console.log('The owner is still signed in, the password still signs in, and the customer is there.');
  }
} finally {
  await browser.close();
}
