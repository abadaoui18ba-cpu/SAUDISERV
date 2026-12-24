import { expect, test } from './support/test';
import { asOwner, codeIn, confirmLinkIn, emailsTo, lastEmail, lastText, passwordLinkIn, resetLink, savedPreferences, testEmail, testMobile, textsTo, unconfirm } from './support/db';
import { arabicDigits, expectNoSidewaysScroll, openNewShop, signInOnAnotherDevice, signInWithPassword, signOut, signUpNewShop, signUpWithEmailAccount } from './support/flows';

// Each test below starts its own shop with a new number or email address, through the real screens.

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

test('a new shop signs up with a name, the shop’s name, a mobile number, an email address and a password, then signs in with them', async ({ page }, info) => {
  const account = { name: 'سالم', email: testEmail(info.workerIndex), password: `حرير-${info.workerIndex}-kh2026` };
  const mobile = testMobile(info.workerIndex);

  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الدخول');
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'أنشئ حساب محلك' }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('أنشئ حساب محلك');
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page.getByText('هذه الخانة مطلوبة.')).toHaveCount(5);
  await expectNoSidewaysScroll(page);

  const password = page.getByLabel('كلمة المرور', { exact: true });
  await page.getByLabel('الاسم الكامل').fill(account.name);
  await page.getByLabel('اسم المحل').fill('خياط التجربة');
  await page.getByLabel('رقم الجوال').fill('0551234');
  await page.getByLabel('البريد الإلكتروني').fill('salem@');
  await password.fill('12345678');
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page.getByText('رقم جوال سعودي من 10 أرقام يبدأ بـ 05.')).toBeVisible();
  await expect(page.getByText('اكتب بريداً إلكترونياً صحيحاً، مثل name@example.com.')).toBeVisible();
  await expect(page.getByText('كلمة المرور هذه من الأكثر استخداماً، فيسهل تخمينها. اختر غيرها.')).toBeVisible();
  // What was typed comes back, but not a password that is itself refused.
  await expect(page.getByLabel('الاسم الكامل')).toHaveValue(account.name);
  await expect(page.getByLabel('رقم الجوال')).toHaveValue('0551234');
  await expect(page.getByLabel('البريد الإلكتروني')).toHaveValue('salem@');
  await expect(password).toHaveValue('');

  // The number typed on an Arabic keyboard.
  await page.getByLabel('رقم الجوال').fill(arabicDigits(mobile.local));
  // A big mail service's name mistyped: the page asks, and keeps the password, which was fine (decisions 326 and 329).
  await password.fill(account.password);
  await page.getByLabel('البريد الإلكتروني').fill('salem@gmial.com');
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page.getByText(/^راجع البريد: هل تقصد/)).toContainText('salem@gmail.com');
  await expect(password).toHaveValue(account.password);
  // The server never had it to send back: it is not in the page's own code either.
  expect(await password.getAttribute('value')).toBeNull();

  // The password shows while typed, when asked.
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'أظهر كلمة المرور' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue(account.password);
  // An address is one account whatever its letters' case.
  await page.getByLabel('البريد الإلكتروني').fill(account.email.toUpperCase());
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();

  // The account is made, and its address is confirmed first (decisions 267 and 300): the page says
  // so, a code and a button went to it, and nothing else opens until it is confirmed.
  await expect(page).toHaveURL(/\/confirm\?next=%2Fwelcome$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('تم إنشاء حسابك');
  await expect(page.getByText(/بقيت خطوة واحدة: أكّد بريدك الإلكتروني/)).toContainText(account.email);
  // Each step after its number (or the done one's tick).
  await expect(page.getByRole('list', { name: 'خطوات التسجيل' }).getByRole('listitem')).toHaveText([
    /أُنشئ الحساب$/,
    /أكّد بريدك الإلكتروني$/,
    /يُفتح محلك مجاناً لمدة 3 أيام$/,
  ]);
  await expectNoSidewaysScroll(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/confirm$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/confirm\?next=%2Fwelcome$/);
  const email = await lastEmail(account.email);
  const code = codeIn(email.body);
  expect(email.subject).toBe(`رمز التأكيد في خيط: ${code}`);
  expect(email.body).toContain(`مرحباً ${account.name}،`);
  expect(email.body).toMatch(/\/confirm\/link\/[0-9a-f]{32}[\w-]{43}/);
  await page.getByLabel('الرمز', { exact: true }).fill(`${(Number(code[0]) + 1) % 10}${code.slice(1)}`);
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(page.getByText('الرمز غير صحيح. بقيت 4 محاولات.')).toBeVisible();
  // Typed on an Arabic keyboard, the right code still works.
  await page.getByLabel('الرمز', { exact: true }).fill(arabicDigits(code));
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();

  // The welcome page: the 3 free days have started, with their clock and the first steps.
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText(/بدأت تجربتك المجانية: 3 أيام لتجرّب كل ما في خيط\.$/)).toContainText(`أهلاً \u2068${account.name}\u2069.`);
  const ticket = page.getByRole('region', { name: 'خياط التجربة' });
  await expect(ticket.getByText('التجربة المجانية تعمل')).toBeVisible();
  await expect(ticket.getByRole('timer')).toBeVisible();
  await expect(ticket.getByRole('list', { name: 'خطواتك الأولى' }).getByRole('listitem')).toHaveCount(3);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'افتح محلي' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // The first steps lead to the first order.
  const steps = page.getByRole('region', { name: 'ابدأ من هنا' });
  await expect(steps.getByRole('listitem')).toHaveCount(6);
  await expect(steps.getByRole('link', { name: 'جهّز الورشة' })).toHaveAttribute('href', '/settings/team#tablets');
  await expect(steps.getByRole('link', { name: 'خذ طلباً' })).toHaveAttribute('href', '/take');
  // The owner sees the time left at the top of every page, and the way to subscribe.
  const bar = page.getByRole('complementary', { name: 'اشتراكك' });
  await expect(bar).toContainText(/المتبقي من تجربتك المجانية: (يومان|3 أيام)/);
  await bar.getByRole('link', { name: 'اشترك' }).click();
  await expect(page).toHaveURL(/\/subscribe$/);
  await expect(page.getByRole('heading', { level: 2, name: 'طريقة الاشتراك' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The first branch was made with the shop.
  await page.goto('/settings/branches');
  await expect(page.getByRole('heading', { level: 2, name: 'الفرع الرئيسي' })).toBeVisible();

  // The number is kept as the owner's contact, theirs to change under Team, and nothing was sent to it (decision 376).
  await page.goto('/settings/team');
  await page.getByRole('main').getByRole('link', { name: account.name }).click();
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(mobile.local.replace(/^(\d{3})(\d{3})/, '$1 $2 '));
  expect(await textsTo(mobile.e164)).toBe(0);

  await page.goto('/account');
  const details = page.getByRole('region', { name: 'الحساب' });
  await expect(details).toContainText(account.email);
  await expect(page.getByRole('main').getByText('خياط التجربة')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);

  // The same address can't make a second account.
  await page.goto('/sign-up');
  await page.getByLabel('الاسم الكامل').fill('آخر');
  await page.getByLabel('اسم المحل').fill('محل آخر');
  await page.getByLabel('رقم الجوال').fill(mobile.local);
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill('another long password');
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page.locator('[data-form-message]')).toHaveText('يوجد حساب بهذا البريد الإلكتروني. ادخل به');
  await page.getByRole('link', { name: 'ادخل به' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  // A wrong password, then the right one.
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(`${account.password}x`);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page.getByText('البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeVisible();
  await expect(page.getByLabel('البريد الإلكتروني')).toHaveValue(account.email);
  await expectNoSidewaysScroll(page);
  await signInWithPassword(page, account);
  await expect(page).toHaveURL(/\/dashboard$/);

  // A forgotten password gets a link by email (its own test below).
  await signOut(page);
  await page.getByRole('link', { name: 'نسيت كلمة المرور؟' }).click();
  await expect(page).toHaveURL(/\/sign-in\/forgot$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('نسيت كلمة المرور');
  await expect(page.getByText('اكتب البريد الإلكتروني لحسابك، وسنرسل إليه رابطاً تختار به كلمة مرور جديدة.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'رجوع إلى الدخول' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a forgotten password: the page emails a link that sets a new password once, and confirms the address', async ({ page, browser, csp }, info) => {
  const account = { name: 'منيرة', email: testEmail(info.workerIndex), password: `صوف-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, 'خياط النسيان');
  await signOut(page);
  // An account made before Khayt sent emails: its address was never confirmed.
  await unconfirm(account.email);

  await page.getByRole('link', { name: 'نسيت كلمة المرور؟' }).click();
  await expect(page).toHaveURL(/\/sign-in\/forgot$/);
  await page.getByRole('button', { name: 'أرسل الرابط' }).click();
  await expect(page.getByText('هذه الخانة مطلوبة.')).toBeVisible();
  // The same answer for an address no account has, and nothing is sent.
  const sent = page.getByText(/^إن كان لهذا البريد حساب فقد أرسلنا إليه رابطاً/);
  const nobody = testEmail(info.workerIndex);
  await page.getByLabel('البريد الإلكتروني').fill(nobody);
  await page.getByRole('button', { name: 'أرسل الرابط' }).click();
  await expect(sent).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(await emailsTo(nobody)).toBe(0);

  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByRole('button', { name: 'أرسل الرابط' }).click();
  const email = await lastEmail(account.email);
  expect(email.subject).toBe('اختر كلمة مرور جديدة لحسابك في خيط');
  expect(email.body).toContain(account.email);
  const link = passwordLinkIn(email.body);

  // Opened on another device: the new password signs in there, every other device is signed out.
  const other = await browser.newPage();
  csp.watch(other.context());
  await other.goto(link);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('اختر كلمة مرور جديدة');
  await expectNoSidewaysScroll(other);
  await other.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('a new long password');
  await other.getByRole('button', { name: 'احفظ وادخل' }).click();
  // Only the address's inbox had the link: it is confirmed, so the shop opens.
  await expect(other).toHaveURL(/\/dashboard$/);

  // Spent: its page offers a new one.
  await other.goto(link);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('رابط كلمة المرور هذا لم يعد يعمل');
  await expect(other.getByText('الرابط يعمل مرة واحدة خلال ساعة واحدة من إرساله. اطلب رابطاً جديداً.')).toBeVisible();
  await other.getByRole('link', { name: 'اطلب رابطاً جديداً' }).click();
  await expect(other).toHaveURL(/\/sign-in\/forgot$/);
  await other.close();

  await signInWithPassword(page, { email: account.email, password: 'a new long password' });
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('an account made before Khayt sent emails confirms its address at its next visit, correcting a mistyped one', async ({ page }, info) => {
  const typo = testEmail(info.workerIndex);
  const right = testEmail(info.workerIndex);
  const account = { name: 'بدر', email: typo, password: `كتان-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, 'خياط بدر');
  await unconfirm(typo);

  // Every page of the shop, and its files, wait for the address (decision 267); opening one sends nothing.
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/confirm$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('أكّد بريدك الإلكتروني');
  await expect(page.getByText(/^قبل أن تكمل، أكّد أن/)).toContainText(typo);
  await expectNoSidewaysScroll(page);
  for (const path of ['/customers', '/account', '/sign-in', '/sign-up', '/']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/confirm$/);
  }
  expect((await page.request.get('/api/shop/logo')).status()).toBe(404);
  expect(await emailsTo(typo)).toBe(0);

  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page.getByText(/^أرسلنا رمزاً من 6 أرقام إلى/)).toContainText(typo);
  await expect(page.getByText('لم تجده في البريد الوارد بعد دقيقة؟ ابحث في مجلد الرسائل غير المرغوب فيها.')).toBeVisible();
  expect(await emailsTo(typo)).toBe(1);

  // The address was mistyped: corrected with the account's password, the next code goes to the right one at once.
  await page.getByText('البريد غير صحيح؟').click();
  await page.getByLabel('البريد الإلكتروني الصحيح').fill(right);
  await page.getByLabel('كلمة المرور', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'غيّره وأرسل الرمز' }).click();
  await expect(page.getByText('كلمة المرور الحالية غير صحيحة.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'غيّره وأرسل الرمز' }).click();
  await expect(page.getByText(/^أرسلنا رمزاً إلى/)).toContainText(right);
  await expect(page.getByText(/^أرسلنا رمزاً من 6 أرقام إلى/)).toContainText(right);
  // The code that went to the mistyped address no longer works.
  await page.getByLabel('الرمز', { exact: true }).fill(codeIn((await lastEmail(typo)).body));
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(page.getByText(/^الرمز غير صحيح/)).toBeVisible();
  await page.getByLabel('الرمز', { exact: true }).fill(codeIn((await lastEmail(right)).body));
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);

  await page.goto('/account');
  await expect(page.getByRole('region', { name: 'الحساب' })).toContainText(right);
});

test('the button in a confirmation email asks for the password on another device, then confirms the address, and the waiting page moves on', async ({
  page,
  browser,
  csp,
}, info) => {
  const account = { name: 'ماجد', email: testEmail(info.workerIndex), password: `جوخ-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, 'خياط الزر');
  await unconfirm(account.email);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/confirm$/);
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page.getByText(/^أرسلنا رمزاً من 6 أرقام إلى/)).toContainText(account.email);
  const link = confirmLinkIn((await lastEmail(account.email)).body);

  // A changed letter: the link doesn't work, and the page says how to get a new one.
  const other = await browser.newPage();
  csp.watch(other.context());
  await other.goto(`${link.slice(0, -1)}${link.endsWith('A') ? 'B' : 'A'}`);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('هذا الرابط لم يعد يعمل');
  await expectNoSidewaysScroll(other);

  // Opened on another device (decision 325): holding the email confirms nothing, nor signs in.
  await other.goto(link);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('أكّد بريدك الإلكتروني');
  await expect(other.getByText(/^للبريد/)).toContainText(account.email);
  await expectNoSidewaysScroll(other);
  await other.getByRole('button', { name: 'أكّد وتابع' }).click();
  await expect(other.getByText('هذه الخانة مطلوبة.')).toBeVisible();
  await other.getByLabel('كلمة المرور', { exact: true }).fill('not the password');
  await other.getByRole('button', { name: 'أكّد وتابع' }).click();
  await expect(other.locator('[data-form-message]')).toHaveText('كلمة المرور غير صحيحة. نسيت كلمة المرور؟');
  await other.goto('/dashboard');
  await expect(other).toHaveURL(/\/sign-in$/);
  await page.reload();
  await expect(page).toHaveURL(/\/confirm$/);

  // The account's password confirms it, and opens the shop there on its welcome page.
  await other.goto(link);
  await other.getByLabel('كلمة المرور', { exact: true }).fill(account.password);
  await other.getByRole('button', { name: 'أكّد وتابع' }).click();
  await expect(other).toHaveURL(/\/welcome$/);
  await other.close();

  // The page that waited for the code moves on by itself.
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 15_000 });
  // Confirmed: the confirmation page has nothing left to ask, and the link says so to anyone.
  await page.goto('/confirm');
  await expect(page).toHaveURL(/\/welcome$/);
  await signOut(page);
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('تم تأكيد بريدك الإلكتروني');
  await page.getByRole('link', { name: 'ادخل', exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a sign-up page opened before the update that asks for the number still makes the shop, without one', async ({ page }, info) => {
  const account = { name: 'ماجد', email: testEmail(info.workerIndex), password: `قماش-${info.workerIndex}-kh2026` };
  await page.goto('/sign-up');
  // The page as it was before that update (decisions 370 and 376).
  await page.locator('input[name="mobile"]').evaluate((field) => field.remove());
  await page.getByLabel('الاسم الكامل').fill(account.name);
  await page.getByLabel('اسم المحل').fill('خياط الصفحة القديمة');
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page).toHaveURL(/\/confirm\?next=%2Fwelcome$/);
  const { rows } = await asOwner((c) => c.query<{ mobile: string | null }>('SELECT s.mobile FROM staff s JOIN users u ON u.id = s.user_id WHERE u.email = $1', [account.email]));
  expect(rows).toEqual([{ mobile: null }]);
});

test('a new owner who leaves before confirming finds the welcome page another day, with the email’s button or the code', async ({ page, browser, csp }, info) => {
  const account = { name: 'هدى', email: testEmail(info.workerIndex), password: `حبر-${info.workerIndex}-kh2026` };
  await page.goto('/sign-up');
  await page.getByLabel('الاسم الكامل').fill(account.name);
  await page.getByLabel('اسم المحل').fill('خياط العودة');
  await page.getByLabel('رقم الجوال').fill(testMobile(info.workerIndex).local);
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page).toHaveURL(/\/confirm\?next=%2Fwelcome$/);
  const email = await lastEmail(account.email);

  // Signed in again elsewhere, the code still confirms, and the welcome page comes next.
  const other = await browser.newPage();
  csp.watch(other.context());
  await signInWithPassword(other, account);
  await expect(other).toHaveURL(/\/confirm$/);
  await other.getByLabel('الرمز', { exact: true }).fill(codeIn(email.body));
  await other.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(other).toHaveURL(/\/welcome$/);
  await other.close();

  // In the browser that signed up, the email's button needs no password.
  await unconfirm(account.email);
  await page.goto('/confirm?next=%2Fwelcome');
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await expect(page.getByText(/أرسلنا إلى/)).toContainText(account.email);
  await page.goto(confirmLinkIn((await lastEmail(account.email)).body));
  await expect(page).toHaveURL(/\/welcome$/);
});

test('a form keeps what was typed when the connection drops, and goes through once it is back', async ({ page, context }, info) => {
  const account = { name: 'عادل', email: testEmail(info.workerIndex), password: `خيط-${info.workerIndex}-kh2026` };
  await page.goto('/sign-up');
  const password = page.getByLabel('كلمة المرور', { exact: true });
  const mobile = testMobile(info.workerIndex);
  await page.getByLabel('الاسم الكامل').fill(account.name);
  await page.getByLabel('اسم المحل').fill('خياط الانقطاع');
  await page.getByLabel('رقم الجوال').fill(mobile.local);
  await page.getByLabel('البريد الإلكتروني').fill(account.email);
  await password.fill(account.password);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page.locator('[data-form-message]')).toHaveText('انقطع الاتصال قبل وصول الرد. ما كتبته ما زال هنا: تأكد من الإنترنت ثم اضغط الزر مرة أخرى.');
  await expect(page.getByLabel('الاسم الكامل')).toHaveValue(account.name);
  await expect(page.getByLabel('اسم المحل')).toHaveValue('خياط الانقطاع');
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(mobile.local);
  await expect(page.getByLabel('البريد الإلكتروني')).toHaveValue(account.email);
  await expect(password).toHaveValue(account.password);
  await expectNoSidewaysScroll(page);
  await context.setOffline(false);
  await page.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(page).toHaveURL(/\/confirm\?next=%2Fwelcome$/);
});

test('a link from Khayt’s team sets a new password once, and signs every other device out', async ({ page, browser, csp }, info) => {
  const account = { name: 'نورة', email: testEmail(info.workerIndex), password: `قماش-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, 'خياط الروابط');

  const link = new URL(await resetLink(account.email)).pathname;
  const other = await browser.newPage();
  csp.watch(other.context());
  await other.goto(link);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('اختر كلمة مرور جديدة');
  await expect(other.getByText(account.email)).toBeVisible();
  await expectNoSidewaysScroll(other);
  await other.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('short');
  await other.getByRole('button', { name: 'احفظ وادخل' }).click();
  await expect(other.getByText('كلمة المرور قصيرة: 8 أحرف على الأقل.')).toBeVisible();
  await other.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('a new long password');
  await other.getByRole('button', { name: 'احفظ وادخل' }).click();
  await expect(other).toHaveURL(/\/dashboard$/);

  // Spent; and the first browser was signed out.
  await other.goto(link);
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('رابط كلمة المرور هذا لم يعد يعمل');
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
  await signInWithPassword(page, { email: account.email, password: 'a new long password' });
  await expect(page).toHaveURL(/\/dashboard$/);
  await other.close();
});

test('a person signs in with a code sent by text message, then creates a shop', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);

  // Not linked from the live site's sign-in page (decision 256), but there for accounts made with a number.
  await page.goto('/sign-in/mobile');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الدخول برقم الجوال');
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
  await expect(page.getByText(/حسابك ليس في فريق أي محل بعد/)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'أنشئ محلاً جديداً' }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('أنشئ محلك');
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await expect(page.getByText('هذه الخانة مطلوبة.')).toHaveCount(2);
  await expectNoSidewaysScroll(page);
  await page.getByLabel('اسم المحل').fill('خياط الرقم');
  await page.getByLabel('الاسم الكامل').fill('سالم');
  // Its own number is filled in.
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(mobile.local.replace(/^(\d{3})(\d{3})/, '$1 $2 '));
  await page.getByRole('button', { name: 'أنشئ المحل' }).click();
  await openNewShop(page);

  await page.goto('/account');
  await expect(page.getByRole('region', { name: 'الحساب' })).toContainText(`${mobile.local.slice(0, 3)} ${mobile.local.slice(3, 6)} ${mobile.local.slice(6)}`);

  // An email address and a password added to the account: the address is confirmed with an emailed code first.
  const email = testEmail(info.workerIndex);
  const card = page.getByRole('region', { name: 'كلمة المرور' });
  await expect(card.getByText('سنرسل إلى البريد رمزاً لتأكيده، ويفتح «خيط» من جديد حين تكتبه.')).toBeVisible();
  await card.getByLabel('البريد الإلكتروني').fill(email);
  await card.getByLabel('كلمة المرور الجديدة', { exact: true }).fill(`ساتان-${info.workerIndex}-kh2026`);
  await card.getByRole('button', { name: 'أضف البريد وكلمة المرور' }).click();
  await expect(page).toHaveURL(/\/confirm$/);
  await page.getByLabel('الرمز', { exact: true }).fill(codeIn((await lastEmail(email)).body));
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto('/account');
  await expect(page.getByRole('region', { name: 'الحساب' })).toContainText(email);
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the owner invites a person with a link; they make their account on it and see only their sections', async ({ page, browser, csp }, info) => {
  const owner = testMobile(info.workerIndex);
  const person = testMobile(info.workerIndex);
  const leila = { name: 'ليلى', email: testEmail(info.workerIndex), password: `استقبال-${info.workerIndex}-kh2026` };
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await signUpNewShop(page, owner, { nameAr: 'محل الدعوات', nameEn: 'Invitations Shop', owner: 'المالك' });

  await page.goto('/settings/team');
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'إضافة شخص' }).click();
  await expect(page).toHaveURL(/\/settings\/team\/new$/);
  await page.getByLabel('الاسم بالعربية').fill(leila.name);
  await page.getByLabel('رقم الجوال').fill('0551234');
  await page.getByLabel('الدور').selectOption('reception');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('رقم جوال سعودي من 10 أرقام يبدأ بـ 05.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByLabel('رقم الجوال').fill(person.local);
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('أُضيف إلى الفريق.')).toBeVisible();
  await expect(page.getByText(/لم تُصنع له دعوة بعد/)).toBeVisible();
  await page.getByRole('button', { name: 'اصنع رابط دعوة' }).click();
  await expect(page.getByText(/رابط دعوة ليلى جاهز/)).toBeVisible();
  const box = page.getByLabel('رابط الدعوة');
  await expect(box).toHaveValue(/\/join\/[\w-]{43}$/);
  const invitation = new URL(await box.inputValue()).pathname;
  // Sent from the owner's own phone: Khayt sends nothing.
  const whatsapp = new URL((await page.getByRole('link', { name: 'أرسله على واتساب' }).getAttribute('href'))!);
  expect(whatsapp.origin + whatsapp.pathname).toBe(`https://wa.me/${person.e164.slice(1)}`);
  expect(whatsapp.searchParams.get('text')).toContain('محل الدعوات يدعوك إلى فريقه على خيط.');
  expect(whatsapp.searchParams.get('text')).toContain(invitation);
  await page.getByRole('button', { name: 'انسخ الرابط' }).click();
  await expect(page.getByText('نُسخ الرابط.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(invitation);
  await expectNoSidewaysScroll(page);
  expect(await textsTo(person.e164)).toBe(0);

  // The person, on their own phone.
  const theirs = await browser.newPage();
  csp.watch(theirs.context());
  await theirs.goto(invitation);
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('انضم إلى فريق محل الدعوات');
  await expect(theirs.getByText('يدعوك محل الدعوات لتعمل معه على خيط بدور: الاستقبال.')).toBeVisible();
  await expect(theirs.getByText('الدعوة باسم ليلى.')).toBeVisible();
  await expectNoSidewaysScroll(theirs);
  await expect(theirs.getByLabel('الاسم الكامل')).toHaveValue(leila.name);
  await theirs.getByLabel('البريد الإلكتروني').fill(leila.email);
  await theirs.getByLabel('كلمة المرور', { exact: true }).fill(leila.password);
  await theirs.getByRole('button', { name: 'أنشئ الحساب وانضم' }).click();
  await expect(theirs).toHaveURL(/\/confirm$/);
  await theirs.getByLabel('الرمز', { exact: true }).fill(codeIn((await lastEmail(leila.email)).body));
  await theirs.getByRole('button', { name: 'تأكيد', exact: true }).click();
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

  // The link worked once.
  const later = await browser.newPage();
  csp.watch(later.context());
  await later.goto(invitation);
  await expect(later.getByRole('heading', { level: 1 })).toHaveText('رابط الدعوة هذا لم يعد يعمل');
  await expectNoSidewaysScroll(later);
  await later.close();

  await page.reload();
  await expect(page.getByText(/^يدخل إلى التطبيق بحساب/)).toContainText(leila.email);
  await page.goto('/settings/team');
  await expect(page.getByRole('row', { name: /ليلى/ })).toContainText('انضم');
});

test('an invited person who has an account signs in on the link’s page and joins', async ({ page, browser, csp }, info) => {
  const owner = testMobile(info.workerIndex);
  const hind = { name: 'هند', email: testEmail(info.workerIndex), password: `خياطة-${info.workerIndex}-kh2026` };
  await signUpNewShop(page, owner, { nameAr: 'محل الشريكة', nameEn: 'Partner Shop', owner: 'المالك' });
  await page.goto('/settings/team/new');
  await page.getByLabel('الاسم بالعربية').fill(hind.name);
  await page.getByLabel('الدور').selectOption('reception');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('أُضيف إلى الفريق.')).toBeVisible();
  await page.getByRole('button', { name: 'اصنع رابط دعوة' }).click();
  const invitation = new URL(await page.getByLabel('رابط الدعوة').inputValue()).pathname;
  // No number: WhatsApp asks whom to send it to.
  expect(await page.getByRole('link', { name: 'أرسله على واتساب' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);

  // Hind has her own shop already, made with her email address.
  const theirs = await browser.newPage();
  csp.watch(theirs.context());
  await signUpWithEmailAccount(theirs, hind, 'خياطة هند');
  await signOut(theirs);
  await theirs.goto(invitation);
  await theirs.getByRole('link', { name: 'ادخل لتنضم' }).click();
  await expect(theirs).toHaveURL(/\/sign-in\?next=%2Fjoin%2F/);
  await expect(theirs.getByText('ادخل بحسابك لتنضم إلى الفريق الذي دعاك.')).toBeVisible();
  await theirs.getByLabel('البريد الإلكتروني').fill(hind.email);
  await theirs.getByLabel('كلمة المرور', { exact: true }).fill(hind.password);
  await theirs.getByRole('button', { name: 'دخول', exact: true }).click();
  // Back on the link's page, signed in.
  await expect(theirs).toHaveURL(new RegExp(`${invitation}$`));
  await expect(theirs.getByText(/^أنت داخل بحساب/)).toContainText(hind.email);
  await expectNoSidewaysScroll(theirs);
  await theirs.getByRole('button', { name: 'انضم إلى الفريق' }).click();
  await expect(theirs).toHaveURL(/\/dashboard$/);
  await theirs.goto('/account');
  await expect(theirs.getByRole('main').getByText('محل الشريكة')).toBeVisible();
  // Both shops are hers now.
  await theirs.goto('/sign-in/shop');
  await expect(theirs.getByRole('main')).toContainText('محل الشريكة');
  await expect(theirs.getByRole('main')).toContainText('خياطة هند');
  await theirs.close();
});

test('My account changes the password, given the current one, and signs the other devices out', async ({ page, browser, csp }, info) => {
  const account = { name: 'فهد', email: testEmail(info.workerIndex), password: `بشت-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, 'خياط فهد');
  const phone = await browser.newPage();
  csp.watch(phone.context());
  await signInWithPassword(phone, account);
  await expect(phone).toHaveURL(/\/dashboard$/);

  await page.goto('/account');
  const card = page.getByRole('region', { name: 'كلمة المرور' });
  await card.getByLabel('كلمة المرور الحالية', { exact: true }).fill('not the password');
  await card.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('a new long password');
  await card.getByRole('button', { name: 'غيّر كلمة المرور' }).click();
  await expect(card.getByText('كلمة المرور الحالية غير صحيحة.')).toBeVisible();
  await expect(card.getByLabel('كلمة المرور الحالية', { exact: true })).toHaveValue('');
  await expectNoSidewaysScroll(page);

  await card.getByLabel('كلمة المرور الحالية', { exact: true }).fill(account.password);
  await card.getByLabel('كلمة المرور الجديدة', { exact: true }).fill('a new long password');
  await card.getByRole('button', { name: 'غيّر كلمة المرور' }).click();
  await expect(card.getByText('غُيّرت كلمة المرور، وسُجّل الخروج من الأجهزة الأخرى.')).toBeVisible();
  await phone.reload();
  await expect(phone).toHaveURL(/\/sign-in$/);
  await signInWithPassword(phone, { email: account.email, password: 'a new long password' });
  await expect(phone).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard$/);
  await phone.close();
});

test('Continue with Google goes to Google with a state, a nonce and PKCE, and an answer that isn’t this browser’s is refused', async ({ page }) => {
  // The tests never reach Google: they read where the app sends the browser, without going there.
  await page.route('https://accounts.google.com/**', (route) => route.abort());
  await page.goto('/sign-in');
  await expect(page.getByRole('link', { name: 'المتابعة باستخدام Google' })).toHaveAttribute('href', '/api/auth/google');
  // The browser's own request (it keeps the cookie the answer sets), stopped at the redirect.
  const started = await page.request.get('/api/auth/google', { maxRedirects: 0 });
  expect(started.status()).toBe(307);
  const asked = new URL(started.headers()['location'] ?? '');
  expect(asked.origin + asked.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  const q = Object.fromEntries(asked.searchParams);
  expect(q).toMatchObject({ response_type: 'code', scope: 'openid email profile', code_challenge_method: 'S256', prompt: 'select_account', hl: 'ar' });
  expect(q.client_id).toMatch(/\.apps\.googleusercontent\.com$/);
  expect(q.redirect_uri).toMatch(/\/api\/auth\/google\/callback$/);
  for (const key of ['state', 'nonce', 'code_challenge'] as const) expect(q[key]).toMatch(/^[\w-]{43}$/);
  // What the answer must match stays in this browser, for the callback only.
  const cookie = (await page.context().cookies()).find((c) => c.name === 'khayt_google');
  expect(cookie).toMatchObject({ path: '/api/auth/google', httpOnly: true, sameSite: 'Lax' });

  // The person said no at Google.
  await page.goto(`/api/auth/google/callback?error=access_denied&state=${q.state}`);
  await expect(page).toHaveURL(/\/sign-in\?google=cancelled$/);
  await expect(page.getByText('أُلغي الدخول بحساب Google.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  // An answer this browser didn't ask for: its state was used once.
  await page.goto(`/api/auth/google/callback?code=made-up&state=${q.state}`);
  await expect(page).toHaveURL(/\/sign-in\?google=failed$/);
  await expect(page.getByText('لم يكتمل الدخول بحساب Google. حاول مرة أخرى.')).toBeVisible();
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

  await page.getByRole('navigation', { name: 'أقسام الإعدادات' }).getByRole('link', { name: 'بيانات المحل' }).click();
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

  // A phone's photo, far over the 1 MB a logo may weigh: the browser makes it smaller first.
  const photo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [3000, 2000];
    const ctx = canvas.getContext('2d')!;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 65_536) crypto.getRandomValues(pixels.data.subarray(i, Math.min(i + 65_536, pixels.data.length)));
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = 255;
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  });
  const file = Buffer.from(photo, 'base64');
  expect(file.length).toBeGreaterThan(3 * 1024 * 1024);
  await logoInput.setInputFiles({ name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: file });
  await expect.poll(() => logoInput.evaluate((input: HTMLInputElement) => input.files?.[0]?.size ?? Infinity)).toBeLessThanOrEqual(1024 * 1024);
  await expect(page.getByText('IMG_2041.jpg')).toBeVisible();
  await page.getByRole('button', { name: 'ارفع الشعار' }).click();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(200);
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
  await expect(others.getByRole('status')).toHaveText('تم تسجيل الخروج من الأجهزة الأخرى. يحتاج كل منها إلى الدخول مرة أخرى.');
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
  await expect(othersEn.getByRole('status')).toHaveText('Signed out of the other devices. Each needs to sign in again.');
  await lost.close();
});
