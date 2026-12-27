import type { APIRequestContext, Page } from '@playwright/test';
import { expectNoSidewaysScroll, drawSignature, signInAsDemoOwner } from './support/flows';
import { expect, test } from './support/test';

// The landing page is what a visitor who isn't signed in gets at the address everyone opens. Motion
// is reduced, as a visitor can ask: the hero's show of designs and the screens' slideshow then wait
// for the visitor, so what the tests read stays put.
test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

/**
 * Opens the page and waits until its script has taken it over: a click before that does nothing.
 * With motion reduced, that is when the order's thread is drawn whole, every knot lit.
 */
async function openLanding(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#thread [data-knot][data-on]')).toHaveCount(8);
}

const SECTIONS_AR = [
  'الدفتر يضيع. الخيط لا يضيع.',
  'كل قطعة تمشي على نفس الخيط، وأنت ترى أين وصلت.',
  'الاستقبال وجيبك والورشة يرون نفس الطلب.',
  'رابط خاص. يرى ثوبه، يوقّع، وتبدأ الورشة.',
  'عميلك يعرف قبل أن يسأل.',
  'ما يحفظه أشطر موظف عندك، يطبّقه النظام في كل مرة.',
  'قبل أن تبدأ، الإجابات باختصار.',
  'شغّل محلك على خيط، 7 أيام مجاناً.',
];

const SECTIONS_EN = [
  'The notebook gets lost. The thread doesn’t.',
  'Every piece follows the same thread, and you can see where it is.',
  'The counter, your pocket and the workshop see the same order.',
  'A private link. He sees his thobe, signs, and the workshop starts.',
  'Your customer knows before he asks.',
  'What your best employee knows by heart, the system applies every time.',
  'Before you start, the short answers.',
  'Run your shop on Khayt, free for 7 days.',
];

test('a visitor gets the landing page in Arabic, with the demo shop’s screens, then in English', async ({ page }, info) => {
  await openLanding(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page).toHaveTitle('خيط · نظام محلات الخياطة الرجالية وورشها');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('من أول مقاس إلى آخر غرزة، خيط واحد.');
  for (const name of SECTIONS_AR) await expect(page.getByRole('heading', { level: 2, name })).toBeAttached();
  // On a phone the bar keeps the logo, the language and the sign-up; the page is one scroll.
  if (info.project.name === 'desktop') {
    const nav = page.getByRole('navigation', { name: 'أقسام الصفحة' });
    await expect(nav.getByRole('link', { name: 'الشاشات' })).toHaveAttribute('href', '#screens');
    await expect(nav.getByRole('link', { name: 'الدخول' })).toHaveAttribute('href', '/sign-in');
  }
  await expect(page.getByRole('link', { name: 'الدخول' }).first()).toHaveAttribute('href', '/sign-in');
  // The order's eight stages, each with who has the piece.
  await expect(page.getByRole('list', { name: 'مسار الطلب' }).getByRole('listitem')).toHaveCount(8);
  await expectNoSidewaysScroll(page);

  // The screens are pictures of the demo shop, one per tab.
  const panel = page.locator('#screens').getByRole('tabpanel');
  await panel.scrollIntoViewIfNeeded();
  const dashboard = panel.getByRole('img', { name: 'لوحة المتابعة' });
  await expect.poll(() => dashboard.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(1700);
  await page.getByRole('tab', { name: 'لوحة الإنتاج' }).click();
  await expect(page.getByRole('tab', { name: 'لوحة الإنتاج' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('img', { name: 'لوحة الإنتاج' })).toBeVisible();
  await expect(page.getByText('كل قطعة في مرحلتها، من استلام الطلب إلى الجاهز.')).toBeVisible();

  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page).toHaveTitle('Khayt · Runs men’s tailoring shops and their workshops');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('From the first measure to the last stitch, one thread.');
  for (const name of SECTIONS_EN) await expect(page.getByRole('heading', { level: 2, name })).toBeAttached();
  // The screen chosen stays chosen, in the other language's pictures.
  const shot = page.locator('#screens').getByRole('tabpanel').getByRole('img', { name: 'Production board' });
  await shot.scrollIntoViewIfNeeded();
  await expect.poll(() => shot.evaluate((img) => (img as HTMLImageElement).currentSrc)).toMatch(/\/landing\/shots\/board-en\.webp$/);
  await expectNoSidewaysScroll(page);
});

test('Khayt’s sections open one at a time, each with its own screens of the demo shop', async ({ page }) => {
  await openLanding(page);
  const all = page.getByRole('region', { name: 'من أول مقاس إلى آخر قيد في الحسابات.' });
  await all.scrollIntoViewIfNeeded();
  // What every shop has, then the sections: e-invoicing only where the server is set up for it.
  await expect(all.getByRole('list', { name: 'في كل محل' }).getByRole('listitem')).toHaveCount(7);
  const tabs = all.getByRole('tablist', { name: 'أقسام خيط' }).getByRole('tab');
  const count = await tabs.count();
  expect([6, 7]).toContain(count);
  await expect(page.getByRole('region', { name: 'خيط بالأرقام' }).getByRole('listitem').nth(2)).toContainText(String(count));
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  const panel = all.getByRole('tabpanel');
  await expect(panel.getByRole('heading', { level: 3, name: 'المخزون' })).toBeVisible();
  await expect(panel.getByRole('listitem')).toHaveCount(5);
  const loaded = (name: string, file: RegExp) => async () => {
    const shot = panel.getByRole('img', { name });
    await shot.scrollIntoViewIfNeeded();
    await expect.poll(() => shot.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(1700);
    await expect.poll(() => shot.evaluate((img) => (img as HTMLImageElement).currentSrc)).toMatch(file);
  };
  await loaded('المخزون: الأقمشة بالطاقة', /\/landing\/sections\/stock-1-ar\.webp$/)();

  // What is sold beside the thobe, with its own pictures.
  await all.getByRole('tab', { name: 'المنتجات' }).click();
  await expect(panel.getByRole('heading', { level: 3, name: 'المنتجات' })).toBeVisible();
  await loaded('المنتجات: الأصناف', /\/landing\/sections\/retail-1-ar\.webp$/)();

  // Another section, then another of its screens.
  await all.getByRole('tab', { name: 'المحاسبة' }).click();
  await expect(all.getByRole('tab', { name: 'المحاسبة' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByText('خيط لا يقدّم الإقرار عنك.', { exact: false })).toBeVisible();
  await loaded('المحاسبة: هذا الشهر', /\/landing\/sections\/books-1-ar\.webp$/)();
  const views = panel.getByRole('group', { name: 'شاشات هذا القسم' });
  await views.getByRole('button', { name: 'الإقرار الضريبي' }).click();
  await expect(views.getByRole('button', { name: 'الإقرار الضريبي' })).toHaveAttribute('aria-pressed', 'true');
  await loaded('المحاسبة: الإقرار الضريبي', /\/landing\/sections\/books-3-ar\.webp$/)();
  await expectNoSidewaysScroll(page);

  // In English, the section stays chosen and its pictures are the English ones.
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  const english = page.getByRole('region', { name: 'From the first measure to the last line in the accounts.' }).getByRole('tabpanel');
  await expect(english.getByRole('img', { name: /^Accounts: / })).toHaveAttribute('src', /\/landing\/sections\/books-\d-en\.webp$/);
  await expectNoSidewaysScroll(page);
});

test('the workshop tag dresses the thobe, and the tailor’s words follow it', async ({ page }) => {
  await openLanding(page);
  const tag = page.getByRole('complementary', { name: 'بطاقة الورشة' });
  const thobe = (said: string) => page.getByRole('img', { name: `الثوب كما في البطاقة: ${said}` });
  await expect(thobe('سكري قلاب كبك جبزور مخفي')).toBeVisible();

  const kuwaiti = tag.getByRole('group', { name: 'الياقة' }).getByRole('button', { name: 'كويتية' });
  await kuwaiti.click();
  await expect(kuwaiti).toHaveAttribute('aria-pressed', 'true');
  await expect(thobe('سكري كويتية كبك جبزور مخفي')).toBeVisible();

  // The Emirati collar has a tassel in place of the placket.
  await tag.getByRole('group', { name: 'الياقة' }).getByRole('button', { name: 'إماراتية' }).click();
  await expect(tag.getByRole('group', { name: 'الجبزور' }).getByRole('button', { name: 'أزرار ظاهرة' })).toBeDisabled();
  await expect(tag.getByText('مع الياقة الإماراتية أو العُمانية لا يوجد جبزور: مكانه الطربوشة أو الفراخة.')).toBeVisible();
  await expect(thobe('سكري إماراتية كبك')).toBeVisible();

  await tag.getByRole('button', { name: 'كحلي B-36' }).click();
  await expect(tag.getByRole('button', { name: 'كحلي B-36' })).toHaveAttribute('aria-pressed', 'true');
  await expect(thobe('كحلي إماراتية كبك')).toBeVisible();

  // Front and back.
  const views = page.getByRole('group', { name: 'العرض' });
  await views.getByRole('button', { name: 'الخلف' }).click();
  await expect(views.getByRole('button', { name: 'الخلف' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoSidewaysScroll(page);
});

test('the sample approval link asks for a signature, and a change after approval is a new version', async ({ page }) => {
  await openLanding(page);
  const card = page.getByRole('group', { name: 'رابط اعتماد تجريبي' });
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByText('بانتظار العميل')).toBeVisible();
  await expect(card.getByText('النسخة 1')).toBeVisible();

  await card.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
  await expect(card.getByRole('alert')).toHaveText('الرجاء التوقيع داخل المربع أولاً.');

  await drawSignature(card.getByRole('img', { name: 'مربع التوقيع' }));
  await card.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(card.getByRole('status')).toContainText('بتوقيت الرياض، وتقدر الورشة تبدأ القص.');
  await expect(card.getByRole('status')).toContainText('فتصير النسخة 2');
  await expect(card.getByRole('button', { name: 'تأكيد الاعتماد' })).toBeDisabled();

  // A change on the tag: version 2, waiting for a new signature.
  await page.getByRole('complementary', { name: 'بطاقة الورشة' }).getByRole('button', { name: 'مربع', exact: true }).click();
  await expect(card.getByText('النسخة 2')).toBeVisible();
  await expect(card.getByRole('status')).toHaveText('تغيّر التصميم بعد الاعتماد، فهذه نسخة جديدة وتحتاج توقيعاً جديداً.');
  await expect(card.getByRole('button', { name: 'تأكيد الاعتماد' })).toBeEnabled();
  await card.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
  await expect(card.getByRole('alert')).toHaveText('الرجاء التوقيع داخل المربع أولاً.');
});

test('the rules can be tried: the VAT in a total, and the Arabic search', async ({ page }) => {
  await openLanding(page);
  const total = page.getByLabel('المبلغ شامل الضريبة، ر.س');
  await total.scrollIntoViewIfNeeded();
  await expect(total).toHaveValue('460');
  await total.fill('115');
  const out = page.locator('#rules dl');
  await expect(out.locator('dd')).toHaveText(['100 ر.س', '15 ر.س']);
  await total.fill('مية');
  await expect(total).toHaveAttribute('aria-invalid', 'true');
  await expect(out.locator('dd')).toHaveText(['—', '—']);

  // Typed without the hamza, the name is found, and what matched is marked.
  const search = page.getByLabel('ابحث في الأسماء');
  await search.fill('ابراهيم');
  await expect(page.locator('#rules mark')).toHaveText(['إبراهيم']);
  await expect(page.getByText('يطابق اسم واحد.')).toBeVisible();
  await search.fill('زيد');
  await expect(page.getByText('لا يطابق أي اسم.')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('creating a shop starts on the page, with the account and the shop’s name', async ({ page }) => {
  await openLanding(page);
  // The 7 free days (decisions 302 and 380): among the hero's promises, on its button, and in the questions.
  await expect(page.getByRole('list', { name: 'باختصار' }).getByText('تجربة مجانية 7 أيام', { exact: true })).toBeVisible();
  await expect(page.getByText('ماذا يحدث بعد الأيام السبعة المجانية؟', { exact: true })).toBeAttached();
  await page.getByRole('link', { name: 'جرّب 7 أيام مجاناً' }).first().click();
  await expect(page).toHaveURL(/#start$/);
  const start = page.getByRole('region', { name: 'شغّل محلك على خيط، 7 أيام مجاناً.' });
  await expect(start.getByLabel('الاسم الكامل')).toBeInViewport();
  // What comes next: the address confirmed first, as emails are on for these tests.
  await expect(start.getByRole('list', { name: 'ما يحدث بعدها' }).getByRole('listitem')).toHaveText([
    'أكّد بريدك الإلكتروني بالرمز أو الزر الذي نرسله',
    'يُفتح محلك على خيط مجاناً لمدة 7 أيام',
    'الخطوات الأولى: بيانات محلك وأسعارك وفريقك',
    'روابط دعوة لمن يعمل معك',
  ]);

  // The form is sign-up's own (signUpAction): the server answers it. This one makes no account, as
  // the browser tests share the limit of new accounts per network address (decision 262); the
  // sign-up tests make theirs.
  await start.getByLabel('البريد الإلكتروني').fill('salem@');
  await start.getByRole('button', { name: 'أنشئ الحساب' }).click();
  await expect(start.getByText('اكتب بريداً إلكترونياً صحيحاً، مثل name@example.com.')).toBeVisible();
  await expect(start.getByText('هذه الخانة مطلوبة.')).toHaveCount(4);
  await expect(start.getByLabel('البريد الإلكتروني')).toHaveValue('salem@');
  await expect(page).toHaveURL(/\/#start$/);
  // Or Google's account, when Google sign-in is set up (as for these tests).
  await expect(start.getByRole('link', { name: 'المتابعة باستخدام Google' })).toHaveAttribute('href', '/api/auth/google');
  await expectNoSidewaysScroll(page);
});

/** What a page says of itself to WhatsApp, X or a search engine: its <title> and its <meta> tags. */
async function pageTags(request: APIRequestContext, path: string, lang = 'ar'): Promise<{ title: string; tags: Record<string, string> }> {
  const html = await (await request.get(path, { headers: { cookie: `khayt_locale=${lang}` } })).text();
  const text = (s: string) => s.replaceAll('&#x27;', '’').replaceAll('&amp;', '&');
  const tags = [...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map((m): [string, string] => [m[1] ?? '', text(m[2] ?? '')]);
  return { title: text(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''), tags: Object.fromEntries(tags) };
}

test('a shared link shows Khayt’s words and picture, and search engines find the pages', async ({ playwright, baseURL }) => {
  // Without the browser: what a messaging app or a search engine reads is the page as it is sent.
  const request = await playwright.request.newContext({ baseURL });
  for (const [path, lang, title] of [
    ['/', 'ar', 'خيط · نظام محلات الخياطة الرجالية وورشها'],
    ['/', 'en', 'Khayt · Runs men’s tailoring shops and their workshops'],
    ['/sign-up', 'ar', 'أنشئ حساب محلك'],
  ] as const) {
    const { tags } = await pageTags(request, path, lang);
    expect(tags['og:title'], `${path} ${lang}`).toBe(title);
    expect(tags['og:description'], `${path} ${lang}`).toBe(tags.description);
    expect(tags['twitter:card'], `${path} ${lang}`).toBe('summary_large_image');
    // The picture's address is whole, as they need it, and changes with the free days it says; the file is this server's.
    const picture = new URL(tags['og:image'] ?? '');
    expect(`${picture.pathname}${picture.search}`, `${path} ${lang}`).toBe(`/brand/share-${lang}.jpg?days=7`);
    const file = await request.get(`${picture.pathname}${picture.search}`);
    expect(file.headers()['content-type']).toBe('image/jpeg');
    expect((await file.body()).length).toBeLessThan(300_000);
  }
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/Allow: \/\n/);
  const sitemap = /Sitemap: (\S+)/.exec(robots)?.[1] ?? '';
  expect(await (await request.get(new URL(sitemap).pathname)).text()).toMatch(/<loc>[^<]*\/sign-up<\/loc>/);
  expect((await request.get('/favicon.ico')).status()).toBe(200);

  await request.dispose();
});

test.describe('in the browser inside Instagram', () => {
  // As Instagram's browser describes itself, with the tests' own mark, so the visit isn't recorded.
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_5; ar_SA) Playwright' });

  test('the page offers the email sign-up only, and the sign-in says where Google works', async ({ page }) => {
    await openLanding(page);
    const start = page.getByRole('region', { name: 'شغّل محلك على خيط، 7 أيام مجاناً.' });
    await expect(start.getByLabel('كلمة المرور')).toBeAttached();
    await expect(page.getByRole('link', { name: 'المتابعة باستخدام Google' })).toHaveCount(0);
    await expect(start.getByText(/^سجّل ببريدك الإلكتروني وكلمة مرور\./)).toBeAttached();
    await page.goto('/sign-up');
    await expect(page.getByRole('button', { name: 'أنشئ الحساب' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'المتابعة باستخدام Google' })).toHaveCount(0);
    await page.goto('/sign-in');
    await expect(page.getByText('لا يسمح Google بالدخول من المتصفح داخل هذا التطبيق.', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'المتابعة باستخدام Google' })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });
});

test('someone signed in, and the installed app, skip the landing page', async ({ page, context, baseURL, request }) => {
  // The installed app opens /?source=pwa: signed out, that is the sign-in.
  await page.goto('/?source=pwa');
  await expect(page).toHaveURL(/\/sign-in$/);
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ id: '/', start_url: '/?source=pwa' });

  await signInAsDemoOwner(context, baseURL);
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/?source=pwa');
  await expect(page).toHaveURL(/\/dashboard$/);
});
