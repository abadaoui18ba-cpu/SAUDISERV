/**
 * Steps the browser tests share: signing in through the real screens, starting a new shop,
 * and the checks every screen gets.
 */
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { codeIn, demoOwnerSession, lastText, type TestMobile } from './db';

/** Opens the demo shop as its owner, without the code screens (see demoOwnerSession). */
export async function signInAsDemoOwner(context: BrowserContext, baseURL: string | undefined): Promise<void> {
  if (!baseURL) throw new Error('baseURL is not set in playwright.config.ts');
  await context.addCookies([{ name: 'khayt_session', value: await demoOwnerSession(), url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
}

/** Number, then the code from the text message, as a person does it. Ends after the code is accepted. */
export async function signInWithCode(page: Page, mobile: TestMobile): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('رقم الجوال').fill(mobile.local);
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await page.getByLabel('الرمز', { exact: true }).fill(codeIn(await lastText(mobile.e164)));
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).not.toHaveURL(/\/sign-in\/code$/);
}

export interface NewShop {
  nameAr: string;
  nameEn: string;
  owner: string;
}

/** Signs a new number in and creates its shop; ends on the new shop's dashboard. */
export async function signUpNewShop(page: Page, mobile: TestMobile, shop: NewShop): Promise<void> {
  await signInWithCode(page, mobile);
  await expect(page).toHaveURL(/\/sign-in\/shop$/);
  await page.getByRole('link', { name: 'أنشئ محلاً جديداً' }).click();
  await page.getByLabel('اسم المحل بالعربية').fill(shop.nameAr);
  await page.getByLabel('اسم المحل بالإنجليزية').fill(shop.nameEn);
  await page.getByLabel('اسمك').fill(shop.owner);
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** No screen may scroll sideways, on a 390 px phone above all. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `sideways scroll on ${page.url()}`).toBeLessThanOrEqual(0);
}

/** Arabic-Indic digits, as an Arabic keyboard types them. */
export function arabicDigits(latin: string): string {
  return latin.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
}
