import { expect, test } from './support/test';
import { codeIn, lastText, savedPreferences, testMobile } from './support/db';
import { arabicDigits, expectNoSidewaysScroll, signInOnAnotherDevice, signInWithCode, signUpNewShop } from './support/flows';

// Each test below starts its own shop with a new number, through the real screens.

test.describe('signed out', () => {
  test('the back office and the shop logo ask for sign-in first', async ({ page, request }) => {
    // The address everyone opens shows the landing page instead (landing.spec.ts).
    for (const path of ['/dashboard', '/settings/team', '/account']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in$/);
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('الدخول');
    await expectNoSidewaysScroll(page);
    expect((await request.get('/api/shop/logo')).status()).toBe(404);
  });
});

test('a new shop signs up with a code sent by text message', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);

  await page.goto('/sign-in');
  await page.getByLabel('رقم الجوال').fill('0551234');
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page.getByText('اكتب رقم جوال سعودي من 10 أرقام يبدأ بـ 05.')).toBeVisible();
  await expect(page.getByLabel('رقم الجوال')).toHaveValue('0551234');

  await page.getByLabel('رقم الجوال').fill(mobile.local);
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  await expect(page.getByText(/أرسلنا رمزاً من 6 أرقام إلى/)).toContainText(`${mobile.local.slice(0, 3)} ${mobile.local.slice(3, 6)}`);
  await expectNoSidewaysScroll(page);

  const code = codeIn(await lastText(mobile.e164));
  const wrong = `${(Number(code[0]) + 1) % 10}${code.slice(1)}`;
  await page.getByLabel('الرمز', { exact: true }).fill(wrong);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page.getByText('الرمز غير صحيح. بقيت 4 محاولات.')).toBeVisible();

  // Typed on an Arabic keyboard, the right code still works.
  await page.getByLabel('الرمز', { exact: true }).fill(arabicDigits(code));
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in\/shop$/);
  await expect(page.getByText(/رقمك غير مرتبط بأي محل بعد/)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'أنشئ محلاً جديداً' }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await expect(page.getByText('هذه الخانة مطلوبة.')).toHaveCount(2);
  await expectNoSidewaysScroll(page);

  await page.getByLabel('اسم المحل بالعربية').fill('خياط التجربة');
  await page.getByLabel('اسم المحل بالإنجليزية').fill('Trial Tailors');
  await page.getByLabel('اسمك').fill('سالم');
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'ابدأ من هنا' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'أكمل البيانات' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The first branch was made with the shop.
  await page.goto('/settings/branches');
  await expect(page.getByRole('heading', { level: 2, name: 'الفرع الرئيسي' })).toBeVisible();

  await page.goto('/account');
  await expect(page.getByRole('main').getByText('خياط التجربة')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the owner invites a person, who joins with their own number and sees only their sections', async ({ page, browser, csp }, info) => {
  const owner = testMobile(info.workerIndex);
  const person = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل الدعوات', nameEn: 'Invitations Shop', owner: 'المالك' });

  await page.goto('/settings/team');
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'إضافة شخص' }).click();
  await expect(page).toHaveURL(/\/settings\/team\/new$/);
  await page.getByLabel('الاسم بالعربية').fill('ليلى');
  await page.getByLabel('رقم الجوال').fill('0551234');
  await page.getByLabel('الدور').selectOption('reception');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('رقم جوال سعودي من 10 أرقام يبدأ بـ 05.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByLabel('رقم الجوال').fill(person.local);
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('أُضيف إلى الفريق.')).toBeVisible();
  await expect(page.getByText(/لم تُرسل إليه دعوة بعد/)).toBeVisible();
  await page.getByRole('button', { name: 'أرسل دعوة' }).click();
  await expect(page.getByText(/أُرسلت الدعوة إلى/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  const invitation = await lastText(person.e164);
  expect(invitation).toContain('محل الدعوات أضافك إلى فريقه على خيط.');
  expect(invitation).toMatch(/\/sign-in$/);

  // The person, on their own phone.
  const theirs = await browser.newPage();
  csp.watch(theirs.context());
  await signInWithCode(theirs, person);
  await expect(theirs).toHaveURL(/\/sign-in\/shop$/);
  await expect(theirs.getByText('يدعوك للانضمام بدور: الاستقبال')).toBeVisible();
  await expectNoSidewaysScroll(theirs);
  await theirs.getByRole('button', { name: 'انضمام' }).click();
  await expect(theirs).toHaveURL(/\/dashboard$/);
  // The front desk's dashboard has the day's orders, but not the sales or the workshop.
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText(/ليلى/);
  await expect(theirs.getByLabel('أرقام اليوم').getByRole('link', { name: 'طلبات مفتوحة' })).toBeVisible();
  await expect(theirs.getByText('مبيعات هذا الأسبوع')).toHaveCount(0);
  await expect(theirs.getByRole('region', { name: 'خط الإنتاج، عدد القطع في كل مرحلة' })).toHaveCount(0);
  // The front desk has no setup: no start-here steps, and the server answers 404.
  await expect(theirs.getByRole('heading', { name: 'ابدأ من هنا' })).toHaveCount(0);
  expect((await theirs.goto('/settings/team'))?.status()).toBe(404);
  // It opens and measures customers, but a customer's data and its deletion stay with the owner.
  await theirs.goto('/customers/new');
  await theirs.getByLabel('الاسم', { exact: true }).fill('عميل بلا جوال');
  await theirs.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(theirs).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=person$/);
  await expect(theirs.getByRole('button', { name: 'حفظ المقاسات' })).toBeVisible();
  await expect(theirs.getByRole('region', { name: 'البيانات والخصوصية' })).toHaveCount(0);
  const customer = new URL(theirs.url()).pathname;
  expect((await theirs.request.get(`${customer}/export`)).status()).toBe(404);
  expect((await theirs.goto(`${customer}/delete`))?.status()).toBe(404);
  await theirs.close();

  await page.reload();
  await expect(page.getByText(/يدخل إلى التطبيق برقم/)).toBeVisible();
  await page.goto('/settings/team');
  await expect(page.getByRole('row', { name: /ليلى/ })).toContainText('انضم');
});

test('the owner adds a branch and fills in the shop details and logo', async ({ page }, info) => {
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الفروع', nameEn: 'Branches Shop', owner: 'المالك' });

  await page.goto('/settings/branches');
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'إضافة فرع' }).click();
  await expect(page).toHaveURL(/\/settings\/branches\/new$/);
  await expectNoSidewaysScroll(page);
  await page.getByLabel('اسم الفرع بالعربية').fill('ورشة الحي');
  await page.getByRole('radio', { name: /^ورشة/ }).check();
  await page.getByLabel('رقم الهاتف').fill('011 234 5678');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page).toHaveURL(/\/settings\/branches\?added=1$/);
  await expect(page.getByText('أُضيف الفرع.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'ورشة الحي' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: '011 234 5678' })).toBeVisible();

  await page.getByRole('link', { name: 'بيانات المحل' }).click();
  await expect(page).toHaveURL(/\/settings\/shop$/);
  await page.getByLabel('رقم السجل التجاري').fill('12');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('رقم السجل التجاري 10 أرقام.')).toBeVisible();
  await page.getByLabel('رقم السجل التجاري').fill('1010123456');
  await page.getByLabel('الرقم الضريبي').fill('300000000000003');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('حُفظت التغييرات.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The logo: checked by its bytes on the server, whatever the file is called.
  const logoInput = page.locator('input[type=file][name=logo]');
  await logoInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await page.getByRole('button', { name: 'ارفع الشعار' }).click();
  await expect(page.getByText('الشعار يكون صورة PNG أو JPEG أو WebP.')).toBeVisible();

  await logoInput.setInputFiles('tests/fixtures/images/logo-37x23.png');
  await page.getByRole('button', { name: 'ارفع الشعار' }).click();
  await expect(page.getByText('حُفظ الشعار.')).toBeVisible();
  const logo = page.getByRole('img', { name: 'شعار محل الفروع' });
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(37);
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'احذف الشعار' }).click();
  await expect(page.getByText('حُذف الشعار.')).toBeVisible();
  await expect(page.getByText('لم تُضف شعاراً بعد.')).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'بيانات المحل' })).toBeVisible();
  await expect(page.getByText('تم', { exact: true })).toBeVisible();
});

test('My account switches the language and theme and keeps them on the account', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  await signUpNewShop(page, mobile, { nameAr: 'محل الحساب', nameEn: 'Account Shop', owner: 'المالك' });
  await page.emulateMedia({ colorScheme: 'light' });

  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('حسابي');
  await page.getByRole('radio', { name: 'English' }).check();
  await page.getByRole('radio', { name: 'داكن' }).check();
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My account');
  await expect(page.getByRole('main').getByText('Account Shop')).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(await savedPreferences(mobile.e164)).toEqual({ locale: 'en', theme: 'dark' });

  await page.goto('/settings/team');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Setup');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectNoSidewaysScroll(page);

  await page.goto('/account');
  await page.getByRole('radio', { name: 'العربية' }).check();
  await page.getByRole('radio', { name: 'Same as this device' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  // Following the device: no theme of its own.
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  expect(await savedPreferences(mobile.e164)).toEqual({ locale: 'ar', theme: null });
});

test('My account signs the other devices out, this one staying signed in', async ({ page, browser, baseURL, csp }, info) => {
  const mobile = testMobile(info.workerIndex);
  await signUpNewShop(page, mobile, { nameAr: 'محل الأجهزة', nameEn: 'Devices Shop', owner: 'المالك' });
  await page.goto('/account');
  const others = page.getByRole('region', { name: 'الأجهزة الأخرى' });
  await expect(others.getByTestId('other-devices')).toHaveText('هذا الحساب غير مسجّل الدخول في أي جهاز آخر.');
  await expect(others.getByRole('button')).toHaveCount(0);

  // The same account on a phone that is then lost.
  const lost = await browser.newContext();
  csp.watch(lost);
  await signInOnAnotherDevice(lost, baseURL, mobile);
  const phone = await lost.newPage();
  await phone.goto('/account');
  await expect(phone.getByRole('heading', { level: 1 })).toHaveText('حسابي');

  await page.reload();
  await expect(others.getByTestId('other-devices')).toContainText('مسجّل الدخول أيضاً في جهاز آخر واحد.');
  await expectNoSidewaysScroll(page);
  await others.getByRole('button', { name: 'تسجيل الخروج من الأجهزة الأخرى' }).click();
  await expect(others.getByRole('status')).toHaveText('تم تسجيل الخروج من الأجهزة الأخرى. يحتاج كل منها إلى رمز جديد لتسجيل الدخول مرة أخرى.');
  await expect(others.getByTestId('other-devices')).toHaveText('هذا الحساب غير مسجّل الدخول في أي جهاز آخر.');

  await phone.reload();
  await expect(phone).toHaveURL(/\/sign-in$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard$/);

  // In English too.
  await signInOnAnotherDevice(lost, baseURL, mobile);
  await page.goto('/account');
  await page.getByRole('radio', { name: 'English' }).check();
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My account');
  const othersEn = page.getByRole('region', { name: 'Other devices' });
  await expect(othersEn.getByTestId('other-devices')).toContainText('Also signed in on one other device.');
  await expectNoSidewaysScroll(page);
  await othersEn.getByRole('button', { name: 'Sign out the other devices' }).click();
  await expect(othersEn.getByRole('status')).toHaveText('Signed out of the other devices. Each needs a new code to sign in again.');
  await lost.close();
});
