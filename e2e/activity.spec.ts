import { expect, test } from '@playwright/test';
import { testMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, signInAsDemoOwner, uniqueName } from './support/flows';

/** A name inside a sentence is isolated (src/i18n/text.ts isolate()). */
const iso = (text: string) => `\u2068${text}\u2069`;

test.describe('the activity log', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  // Other tests write to the demo shop's log at the same time: the entry is found by its customer.
  test('shows who added a customer and when, by group, in Arabic and English, and opens the customer', async ({ page }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('سجل', mobile);
    const id = await createCustomer(page, mobile, name);

    await page.goto('/settings');
    await page.getByRole('navigation', { name: 'أقسام الإعدادات' }).getByRole('link', { name: 'سجل النشاط' }).click();
    await expect(page).toHaveURL(/\/settings\/activity$/);
    await expect(page.getByRole('heading', { level: 2, name: 'سجل النشاط' })).toBeVisible();

    const filters = page.getByRole('navigation', { name: 'عرض' });
    await filters.getByRole('link', { name: 'العملاء' }).click();
    await expect(page).toHaveURL(/\?show=customers$/);
    const added = page.getByRole('link', { name: `إضافة العميل ${iso(name)}` });
    await expect(added).toBeVisible();
    // Under it: the time, and who did it.
    await expect(page.getByRole('listitem').filter({ has: added })).toContainText('يوسف العامري');
    await expectNoSidewaysScroll(page);

    await filters.getByRole('link', { name: 'الأسعار' }).click();
    await expect(page).toHaveURL(/\?show=prices$/);
    await expect(added).toHaveCount(0);

    await page.getByRole('button', { name: 'English' }).click();
    await page.getByRole('navigation', { name: 'Show' }).getByRole('link', { name: 'Customers' }).click();
    const inEnglish = page.getByRole('link', { name: `Customer ${iso(name)} added` });
    await expect(inEnglish).toBeVisible();
    await expect(page.getByRole('listitem').filter({ has: inEnglish })).toContainText('Yusuf Al-Amri');
    await expectNoSidewaysScroll(page);

    await inEnglish.click();
    await expect(page).toHaveURL(new RegExp(`/customers/${id}$`));
  });
});
