import { expect, test } from './support/test';
import { signInAsDemoOwner } from './support/flows';

test.describe('signed out', () => {
  test('answers unknown pages with a 404 page', async ({ page }) => {
    const res = await page.goto('/no-such-page');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeVisible();
  });

  test('reports its health with the database reachable', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true });
  });

  test('tells a monitoring service which parts of the server work', async ({ request }) => {
    const res = await request.get('/api/health/all');
    expect(res.headers()['cache-control']).toBe('no-store');
    const { ok, down } = (await res.json()) as { ok: boolean; down: string[] };
    expect(res.status()).toBe(ok ? 200 : 503);
    expect(ok).toBe(down.length === 0);
    // The storage, the worker and the database run beside this copy; nobody backs it up, and its disk is the tests' machine's.
    expect(down.filter((part) => !['backup', 'disk'].includes(part))).toEqual([]);
  });
});

test.describe('signed in as the demo owner', () => {
  // These tests only read the demo shop, so they can share it.
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test.describe('app shell', () => {
    test('opens in Arabic, right to left, and switches to English', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      // The dashboard greets the owner by name, by the time of day in Riyadh.
      await expect(page).toHaveTitle(/لوحة المتابعة/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^(صباح|مساء) الخير يا \u2068يوسف\u2069$/);

      await page.getByRole('button', { name: 'English' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page).toHaveTitle(/Dashboard/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), \u2068Yusuf\u2069$/);

      await page.getByRole('button', { name: 'العربية' }).click();
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    });

    test('switches between light and dark and keeps the choice', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto('/dashboard');
      await page.getByRole('button', { name: 'تبديل الوضع الفاتح أو الداكن' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    });
  });

  test.describe('desktop', () => {
    test.skip(({ isMobile }) => isMobile, 'desktop layout only');

    test('shows the side menu with the sections and marks the open page', async ({ page }) => {
      await page.goto('/dashboard');
      const menu = page.getByRole('navigation', { name: 'الأقسام' });
      await expect(menu).toBeVisible();
      // The nine of every shop, and those the demo shop has switched on.
      const switchedOn = [['المنتجات', '/products'], ['المخزون', '/stock'], ['المشتريات', '/purchasing'], ['المحاسبة', '/accounts'], ['الموظفون والرواتب', '/people'], ['العملاء والتسويق', '/marketing']] as const;
      await expect(menu.getByRole('link')).toHaveCount(9 + switchedOn.length);
      for (const [name, href] of switchedOn) await expect(menu.getByRole('link', { name })).toHaveAttribute('href', href);
      await expect(menu.getByRole('link', { name: 'لوحة المتابعة' })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('navigation', { name: 'أقسام التطبيق' })).toBeHidden();

      await menu.getByRole('link', { name: 'الطلبات' }).click();
      await expect(page).toHaveURL(/\/orders$/);
      await expect(menu.getByRole('link', { name: 'الطلبات' })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('الطلبات');
    });

    test('puts the side menu on the right in Arabic and on the left in English', async ({ page }) => {
      await page.goto('/dashboard');
      const menu = page.getByRole('navigation', { name: 'الأقسام' });
      const ar = await menu.boundingBox();
      expect(ar && ar.x).toBeGreaterThan(700);
      await page.getByRole('button', { name: 'English' }).click();
      const en = await page.getByRole('navigation', { name: 'Sections' }).boundingBox();
      expect(en && en.x).toBeLessThan(100);
    });
  });

  test.describe('phone', () => {
    test.skip(({ isMobile }) => !isMobile, 'phone layout only');

    test('shows bottom tabs instead of the side menu', async ({ page }) => {
      await page.goto('/dashboard');
      const tabs = page.getByRole('navigation', { name: 'أقسام التطبيق' });
      await expect(tabs).toBeVisible();
      await expect(tabs.getByRole('link')).toHaveText(['الرئيسية', 'الطلبات', 'جديد', 'العملاء', 'المزيد']);
      await expect(page.getByRole('navigation', { name: 'الأقسام' })).toBeHidden();

      // New opens the four steps of an order on the phone, which have their own header.
      await tabs.getByRole('link', { name: 'جديد' }).click();
      await expect(page).toHaveURL(/\/take$/);
      await expect(page.getByRole('heading', { level: 1, name: 'العميل' })).toBeVisible();
      await expect(tabs).toHaveCount(0);
      await page.goBack();

      await tabs.getByRole('link', { name: 'المزيد' }).click();
      await expect(page.getByRole('link', { name: 'الإعدادات' })).toBeVisible();
    });

    test('keeps touch targets at least 44 px tall', async ({ page }) => {
      await page.goto('/dashboard');
      const targets = [
        ...(await page.getByRole('navigation', { name: 'أقسام التطبيق' }).getByRole('link').all()),
        page.getByRole('button', { name: 'English' }),
        page.getByRole('button', { name: 'تبديل الوضع الفاتح أو الداكن' }),
      ];
      for (const target of targets) {
        const box = await target.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    });
  });
});
