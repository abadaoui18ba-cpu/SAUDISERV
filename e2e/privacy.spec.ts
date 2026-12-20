import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './support/flows';

test.describe('the privacy notice', () => {
  test('is open to anyone from the sign-in page, in Arabic and English, with the retention rule’s periods', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'إشعار الخصوصية' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page).toHaveTitle(/إشعار الخصوصية/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('إشعار الخصوصية');
    const howLong = page.getByRole('region', { name: 'مدة حفظها' });
    await expect(howLong).toContainText('فإذا مضت 5 سنوات دون أي تعامل مع المحل');
    await expect(howLong).toContainText('تُحذف الرسائل بعد 12 شهراً من إرسالها.');
    await expect(howLong).toContainText('يُحذف سجل من فتح بياناتك بعد سنتين.');
    await expect(howLong).toContainText('تُحذف النسخ الاحتياطية للنظام، المحفوظة للتعافي من الأعطال، بعد 30 يوماً');
    await expect(page.getByRole('region', { name: 'ما يحق لك أن تطلبه' })).toContainText('ويمنحه النظام 30 يوماً للرد.');
    await expectNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy notice');
    const kept = page.getByRole('region', { name: 'How long they are kept' });
    await expect(kept).toContainText('After 5 years with nothing at the shop');
    await expect(kept).toContainText('Messages are deleted 12 months after they were sent.');
    await expect(kept).toContainText('The record of who opened your details is deleted after 2 years.');
    await expect(kept).toContainText('Backup copies of the system, kept to recover from a failure, are deleted after 30 days');
    await expectNoSidewaysScroll(page);
  });
});
