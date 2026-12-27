/**
 * Steps the browser tests share: signing in through the real screens, starting a new shop,
 * and the checks every screen gets.
 */
import { expect, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { asOwner, codeIn, demoOwnerSession, lastText, newAccountSession, newEmailAccountSession, sessionFor, testEmail, type TestMobile } from './db';

async function addSession(context: BrowserContext, baseURL: string | undefined, token: string): Promise<void> {
  if (!baseURL) throw new Error('baseURL is not set in playwright.config.ts');
  await context.addCookies([{ name: 'khayt_session', value: token, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
}

/** Opens the demo shop as its owner, without the code screens (see demoOwnerSession). */
export async function signInAsDemoOwner(context: BrowserContext, baseURL: string | undefined): Promise<void> {
  await addSession(context, baseURL, await demoOwnerSession());
}

/** Opens a test account's first shop on another device, without the code screens (see sessionFor). */
export async function signInOnAnotherDevice(context: BrowserContext, baseURL: string | undefined, mobile: TestMobile): Promise<void> {
  await addSession(context, baseURL, await sessionFor(mobile.e164));
}

/**
 * Someone who works at the shop, with their own account, signed in on their own browser, as after
 * joining on the owner's invitation (accounts.spec.ts goes through that).
 */
export async function signInAsColleague(
  context: BrowserContext,
  baseURL: string | undefined,
  info: TestInfo,
  shopId: string,
  person: { name: string; role: 'reception' | 'driver' | 'cutter' },
): Promise<void> {
  const email = testEmail(info.workerIndex);
  await newEmailAccountSession({ name: person.name, email, password: `زرار-${info.workerIndex}-kh2026` });
  await asOwner((c) =>
    c.query(
      `INSERT INTO staff (id, tenant_id, branch_id, name_ar, role, user_id, created_at, updated_at)
       SELECT gen_random_uuid(), b.tenant_id, b.id, $3, $4::staff_role, u.id, now(), now()
         FROM branches b CROSS JOIN users u WHERE b.tenant_id = $1 AND u.email = $2
        ORDER BY b.created_at LIMIT 1`,
      [shopId, email, person.name, person.role],
    ),
  );
  await addSession(context, baseURL, await sessionFor(email, shopId));
}

/** A new account for this number, signed in on this device without the code screens (see newAccountSession). */
export async function signInAsNewAccount(context: BrowserContext, baseURL: string | undefined, mobile: TestMobile): Promise<void> {
  await addSession(context, baseURL, await newAccountSession(mobile.e164));
}

/** One of Khayt's admins, signed in on this browser: an account put on the admins list as `pnpm admin add` does. Returns the account's id. */
export async function signInAsAdmin(context: BrowserContext, baseURL: string | undefined, info: TestInfo): Promise<string> {
  const email = testEmail(info.workerIndex);
  const token = await newEmailAccountSession({ name: 'مشرف خيط', email, password: `إبرة-${info.workerIndex}-kh2026` });
  const id = await asOwner(async (c) => {
    const { rows } = await c.query<{ id: string }>('INSERT INTO admins (user_id) SELECT id FROM users WHERE email = $1 RETURNING user_id AS id', [email]);
    return rows[0]?.id;
  });
  if (!id) throw new Error(`No account for ${email}`);
  await addSession(context, baseURL, token);
  return id;
}

/** Number, then the code from the text message, as a person does it (decision 256). Ends after the code is accepted. */
export async function signInWithCode(page: Page, mobile: TestMobile): Promise<void> {
  await page.goto('/sign-in/mobile');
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

/**
 * A new account for this number, signed in without the sign-up screens (see newAccountSession:
 * they have their own tests, and new accounts per network address are limited), then its shop
 * made on the new-shop form (its welcome page, then the shop), and the shop's English name added
 * in Setup, as an owner does. Ends on the new shop's dashboard.
 */
export async function signUpNewShop(page: Page, mobile: TestMobile, shop: NewShop): Promise<void> {
  await page.goto('/sign-up');
  await signInAsNewAccount(page.context(), new URL(page.url()).origin, mobile);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('أنشئ محلك');
  await page.getByLabel('اسم المحل').fill(shop.nameAr);
  await page.getByLabel('الاسم الكامل').fill(shop.owner);
  // The number it signs in with is there already.
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(mobile.local.replace(/^(\d{3})(\d{3})/, '$1 $2 '));
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await openNewShop(page);
  await page.goto('/settings/shop');
  await page.getByLabel('اسم المحل بالإنجليزية').fill(shop.nameEn);
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('حُفظت التغييرات.')).toBeVisible();
  await page.goto('/dashboard');
}

export interface EmailAccount {
  name: string;
  email: string;
  password: string;
  /** The number typed for the shop, when a test looks for it */
  mobile?: string;
}

/**
 * A new account with an email address and a password, signed in without the sign-up form (see
 * newEmailAccountSession), and its shop made on the new-shop form, then its welcome page. Ends on
 * the new shop's dashboard.
 */
export async function signUpWithEmailAccount(page: Page, account: EmailAccount, shopName: string): Promise<void> {
  await page.goto('/sign-up');
  await addSession(page.context(), new URL(page.url()).origin, await newEmailAccountSession(account));
  await page.reload();
  await expect(page.getByLabel('الاسم الكامل')).toHaveValue(account.name);
  await page.getByLabel('اسم المحل').fill(shopName);
  // An account with an address has no number, as one made with Google: the owner types it.
  await expect(page.getByLabel('رقم الجوال')).toHaveValue('');
  await page.getByLabel('رقم الجوال').fill(account.mobile ?? '0509 000 000');
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await openNewShop(page);
}

/** A new shop's welcome page, with its free days running (decision 300), then the shop. Ends on its dashboard. */
export async function openNewShop(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('محلك جاهز');
  await expect(page.getByText('التجربة المجانية تعمل')).toBeVisible();
  await page.getByRole('link', { name: 'افتح محلي' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Signs this browser out, from My account. */
export async function signOut(page: Page): Promise<void> {
  await page.goto('/account');
  await page.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** The email address and password on the sign-in page. Ends after they are accepted. */
export async function signInWithPassword(page: Page, account: Pick<EmailAccount, 'email' | 'password'>): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).not.toHaveURL(/\/sign-in$/);
}

/** A name nobody else in the run has: the test number's last six digits. */
export const uniqueName = (first: string, mobile: TestMobile) => `${first} التجربة ${mobile.local.slice(-6)}`;

/** From the counter: the number, the offer of a new customer, the form, then their page. Returns the id. */
export async function createCustomer(page: Page, mobile: TestMobile, name: string): Promise<string> {
  await page.goto('/customers');
  const search = page.getByRole('searchbox', { name: 'ابحث بالاسم أو رقم الجوال' });
  await search.fill(mobile.local);
  await search.press('Enter');
  await expect(page.getByText('لا يوجد ملف بهذا الرقم')).toBeVisible();
  await page.getByRole('link', { name: 'عميل جديد، خذ المقاسات' }).click();
  await expect(page).toHaveURL(/\/customers\/new\?mobile=/);
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(`${mobile.local.slice(0, 3)} ${mobile.local.slice(3, 6)} ${mobile.local.slice(6)}`);
  await page.getByLabel('الاسم', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=person$/);
  return new URL(page.url()).pathname.split('/')[2]!;
}

/** Plausible measurements, in centimetres, by their Arabic labels. */
export const MEASURES = {
  الطول: '150',
  الكتف: '47',
  'طول الكم': '62',
  الصدر: '110',
  الوسط: '100',
  الحوض: '108',
  الرقبة: '41',
  الكبك: '24',
  'وسع الأسفل': '62',
};

/** The measurement sheet on a customer's page. */
export const measureSheet = (page: Page) => page.locator('form#measure');

export async function typeMeasures(page: Page, values: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(values)) await measureSheet(page).getByLabel(label, { exact: true }).fill(value);
}

/**
 * How tall the thobe stands on a figure, in the canvas's own pixels: its white cloth, top to
 * bottom (the labels are cream, the lines gold). Below zero while nothing is drawn yet.
 */
export async function figureHeight(figure: Locator): Promise<number> {
  return figure.evaluate((canvas: HTMLCanvasElement) => {
    const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let top = height;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x += 4) {
        const p = (y * width + x) * 4;
        if (data[p + 3]! > 200 && data[p]! > 225 && data[p + 1]! > 225 && data[p + 2]! > 225) {
          top = Math.min(top, y);
          bottom = y;
          break;
        }
      }
    }
    return bottom - top;
  });
}

/** The first measurements of the person shown on a customer's page. */
export async function saveFirstMeasures(page: Page): Promise<void> {
  await typeMeasures(page, MEASURES);
  await page.getByRole('button', { name: 'حفظ المقاسات' }).click();
  await expect(page.getByText('حُفظت المقاسات.')).toBeVisible();
}

/** A signature across the box, as a finger draws it. */
export async function drawSignature(box: Locator): Promise<void> {
  await box.scrollIntoViewIfNeeded();
  const b = await box.boundingBox();
  if (!b) throw new Error('The signature box is not on the screen');
  const mouse = box.page().mouse;
  await mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.6);
  await mouse.down();
  for (let i = 1; i <= 40; i++) await mouse.move(b.x + b.width * (0.15 + (0.7 * i) / 40), b.y + b.height * (0.5 + 0.3 * Math.sin(i / 4)));
  await mouse.up();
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

/** A printed document as the browser gets it: a PDF, made on request. Returns its bytes. */
export async function expectPdf(page: Page, link: Locator): Promise<string> {
  await expect(link).toHaveAttribute('target', '_blank');
  const response = await page.request.get((await link.getAttribute('href'))!);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('application/pdf');
  // The pages' policy would stop the browser's own viewer.
  expect(response.headers()['content-security-policy']).toBeUndefined();
  const pdf = (await response.body()).toString('latin1');
  expect(pdf.startsWith('%PDF-')).toBe(true);
  return pdf;
}
