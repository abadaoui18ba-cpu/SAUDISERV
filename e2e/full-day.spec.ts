import { readFileSync } from 'node:fs';
import { createTranslator } from 'next-intl';
import type messages from '../messages/ar.json';
import { formatMoney } from '../src/i18n/format';
import { expect, test } from './support/test';
import { testMobile } from './support/db';
import { drawSignature, expectNoSidewaysScroll, expectPdf, signInAsNewAccount, signInOnAnotherDevice } from './support/flows';

/**
 * A full day in a new shop (brief section 10, M9), once in Arabic and once in English: the owner
 * sets the shop up; a new customer is measured, approves a design at the counter and orders it with
 * a deposit; the workshop tablet's cutter and tailor make it, and the owner finishes and checks it;
 * the customer collects it and pays the rest, having had a text at each step; the tax invoice issued
 * with the order is paid; the drawer closes with the day's cash. The dashboard's figures follow the
 * order through the day, and the activity log keeps it. The labels come from the app's own messages,
 * so the same steps run in both languages. The shop's owner starts signed in, without the code
 * screens (they have their own tests, and codes per network address are limited).
 */

type Language = 'ar' | 'en';

function translator(language: Language) {
  const all = JSON.parse(readFileSync(new URL(`../messages/${language}.json`, import.meta.url), 'utf8')) as typeof messages;
  return createTranslator({ locale: language, messages: all, timeZone: 'Asia/Riyadh' });
}

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The people of the day, in each language. */
const PEOPLE = {
  ar: { owner: 'خالد', customer: 'سالم', cutter: 'قاسم', tailor: 'رفيق', tablet: 'طاولة القص' },
  en: { owner: 'Khalid', customer: 'Salem', cutter: 'Qasim', tailor: 'Rafiq', tablet: 'Cutting table' },
} as const;

/** Plausible measurements, in centimetres. */
const MEASURES = { length: '150', shoulder: '47', sleeve: '62', chest: '110', waist: '100', hip: '108', neck: '41', cuff: '24', hem: '62' } as const;

/** The thobe's price: 250 riyals with VAT, so half of it is the deposit and half is left. */
const PRICE = 250_00;

for (const language of ['ar', 'en'] as const) {
  test(`a full day in a new shop, in ${language === 'ar' ? 'Arabic' : 'English'}: a new customer, approval, order, workshop, pickup, invoice and cash close`, async ({
    page,
    browser,
    baseURL,
    csp,
  }, info) => {
    test.setTimeout(240_000);
    const t = translator(language);
    const people = PEOPLE[language];
    const money = (halalas: number) => formatMoney(halalas, language);
    const owner = testMobile(info.workerIndex);

    /** A figure on the dashboard, by what it counts. */
    const figure = (label: string) =>
      page.getByLabel(t('dashboard.figures.label')).locator('dt').filter({ has: page.getByRole('link', { name: label, exact: true }) }).locator('xpath=following-sibling::dd[1]');
    async function expectFigures(open: number, ready: number, sales: number): Promise<void> {
      await page.goto('/dashboard');
      await expect(figure(t('dashboard.figures.open'))).toHaveText(String(open));
      await expect(figure(t('dashboard.figures.ready'))).toHaveText(String(ready));
      await expect(figure(t('dashboard.figures.sales'))).toHaveText(money(sales));
      await expectNoSidewaysScroll(page);
    }

    // The owner starts the shop on the counter's computer, in their language.
    await signInAsNewAccount(page.context(), baseURL, owner);
    await page.goto('/sign-in/shop');
    if (language === 'en') await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.getByRole('link', { name: t('auth.shops.create') }).click();
    await page.getByLabel(t('auth.signUp.shopName')).fill(language === 'ar' ? 'محل اليوم الكامل' : 'Full Day Tailoring');
    await page.getByLabel(t('auth.signUp.name')).fill(people.owner);
    await page.getByRole('button', { name: t('auth.newShop.submit') }).click();
    // Its free days start (decision 300): the welcome page, then the shop.
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t('subscription.welcome.title'));
    await page.getByRole('link', { name: t('subscription.welcome.open') }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Setup: the thobe's price, the VAT number and the showroom's address (a tax invoice needs both).
    await page.goto('/settings/catalog');
    const prices = page.locator('section').filter({ has: page.getByRole('heading', { name: t('catalogSetup.garments.title'), exact: true }) });
    const thobe = prices.getByRole('group', { name: t('catalog.garments.thobe'), exact: true });
    await thobe.getByLabel(t('catalogSetup.garments.price')).fill(String(PRICE / 100));
    await thobe.getByLabel(t('catalogSetup.garments.workDays')).fill('6');
    await prices.getByRole('button', { name: t('forms.save') }).click();
    await expect(prices.getByText(t('catalogSetup.saved'))).toBeVisible();

    await page.goto('/settings/shop');
    await page.getByLabel(t('shop.vat')).fill('300000000000003');
    await page.getByRole('button', { name: t('forms.save') }).click();
    await expect(page.getByText(t('forms.saved'))).toBeVisible();

    await page.goto('/settings/branches');
    await page.getByRole('link', { name: new RegExp(`^${escaped(t('branches.edit'))}`) }).click();
    await page.getByRole('textbox', { name: new RegExp(`^${escaped(t('branches.form.address'))}`) }).fill('حي العليا، الرياض');
    await page.getByRole('button', { name: t('forms.save') }).click();
    await expect(page.getByText(t('forms.saved'))).toBeVisible();

    // The workshop: a cutter and a tailor, each with a PIN for the tablet.
    for (const [name, role, pin] of [
      [PEOPLE.ar.cutter, 'cutter', '2580'],
      [PEOPLE.ar.tailor, 'tailor', '3690'],
    ] as const) {
      await page.goto('/settings/team/new');
      await page.getByLabel(t('team.form.nameAr')).fill(name);
      await page.getByLabel(t('team.form.nameEn')).fill(role === 'cutter' ? PEOPLE.en.cutter : PEOPLE.en.tailor);
      await page.getByLabel(t('team.form.role')).selectOption(role);
      await page.getByRole('button', { name: t('forms.save') }).click();
      await expect(page.getByText(t('team.form.created'))).toBeVisible();
      const card = page.getByRole('region', { name: t('team.pin.title') });
      await card.getByLabel(t('team.pin.new')).fill(pin);
      await card.getByRole('button', { name: t('team.pin.save') }).click();
      await expect(card.getByText(t('team.pin.saved'))).toBeVisible();
    }

    // A new customer at the counter: their number, their name, their measurements.
    const mobile = testMobile(info.workerIndex);
    const name = `${people.customer} ${mobile.local.slice(-6)}`;
    await page.goto('/customers');
    const search = page.getByRole('searchbox', { name: t('customers.search.label') });
    await search.fill(mobile.local);
    await search.press('Enter');
    await expect(page.getByText(t('customers.search.notFound'))).toBeVisible();
    await page.getByRole('link', { name: t('customers.search.create') }).click();
    await page.getByLabel(t('customers.form.name'), { exact: true }).fill(name);
    await page.getByRole('button', { name: t('customers.form.save') }).click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=person$/);
    const sheet = page.locator('form#measure');
    for (const [measure, value] of Object.entries(MEASURES)) await sheet.getByLabel(t(`customers.measures.${measure as keyof typeof MEASURES}`), { exact: true }).fill(value);
    await page.getByRole('button', { name: t('customers.measurements.saveFirst') }).click();
    await expect(page.getByText(t('customers.measurements.savedFirst'))).toBeVisible();
    await expectNoSidewaysScroll(page);

    // A design, approved by the customer on the shop's screen with a signature.
    await page.getByRole('link', { name: new RegExp(`^${escaped(t('studio.newFor', { name: '' }))}`) }).click();
    await expect(page).toHaveURL(/\/studio\/new\?customer=/);
    await page.getByRole('button', { name: t('studio.screen.title') }).click();
    const screen = page.getByRole('dialog');
    await screen.getByRole('radio', { name: `${t('catalog.colours.B-36')} B-36` }).check();
    await expect(screen.getByText(money(PRICE)).first()).toBeVisible();
    await screen.getByRole('button', { name: t('studio.screen.like') }).click();
    await expect(screen.getByRole('heading', { name: t('studio.screen.check') })).toBeVisible();
    await drawSignature(screen.getByRole('img', { name: t('studio.screen.signatureBox') }));
    await screen.getByRole('button', { name: t('studio.screen.confirm') }).click();
    await expect(screen.getByRole('heading', { name: t('studio.screen.approved') })).toBeVisible();
    await screen.getByRole('button', { name: t('studio.screen.staffBack') }).click();
    await expect(page).toHaveURL(/\/studio\/[0-9a-f-]{36}$/);
    await expectNoSidewaysScroll(page);

    // The order from it: one thobe, half paid now in cash.
    await page.getByRole('link', { name: t('studio.orders.create') }).click();
    await expect(page).toHaveURL(/\/orders\/new\?customer=.+&design=[0-9a-f-]{36}$/);
    const take = page.getByRole('region', { name: t('orders.take.steps.price') });
    await expect(take.getByRole('radio', { name: '50%' })).toBeChecked();
    await expect(take.getByLabel(t('orders.take.form.depositAmount'))).toHaveValue(String(PRICE / 200));
    await take.getByRole('button', { name: t('orders.take.form.create') }).click();
    await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
    const number = `A-${/\/orders\/(\d+)/.exec(page.url())?.[1]}`;
    const orderPage = page.url().replace(/\?.*$/, '');
    await expect(page.getByText(t('orders.take.created', { number }))).toBeVisible();
    await expectNoSidewaysScroll(page);

    // Its tax invoice was issued with it, and the workshop sheet carries the approved front view.
    await page.getByRole('link', { name: t('orders.page.tabs.payments'), exact: true }).click();
    const invoice = page.getByRole('region', { name: t('orders.page.invoice.title') });
    await expectPdf(page, invoice.getByRole('link', { name: 'INV-1' }));
    expect(await expectPdf(page, page.getByRole('link', { name: t('orders.print.sheet') }))).toContain('/Subtype /Image');
    await expectFigures(1, 0, PRICE);

    // To the workshop: the order goes to cutting.
    await page.goto(`${orderPage}?tab=production`);
    await page.getByRole('button', { name: t('orders.page.production.sendToCutting') }).click();
    await expect(page.getByText(t('production.answers.next', { number: iso(number), stage: t('orders.stages.cut') }))).toBeVisible();

    // The owner makes the workshop's tablet, in the same language.
    const workshop = await browser.newContext();
    csp.watch(workshop);
    await signInOnAnotherDevice(workshop, baseURL, owner);
    const tablet = await workshop.newPage();
    await tablet.goto('/settings/team');
    if (language === 'en') await tablet.getByRole('button', { name: 'English' }).click();
    await tablet.getByLabel(t('team.tablets.tabletName')).fill(people.tablet);
    await tablet.getByRole('button', { name: t('team.tablets.setUpButton') }).click();
    await expect(tablet).toHaveURL(/\/workshop$/);
    await expect(tablet.getByRole('heading', { level: 1, name: t('production.workshop.who') })).toBeVisible();

    /** A worker signs in with their PIN, takes the piece, finishes their stage, and locks the tablet. */
    async function work(worker: string, pin: string, next: 'sew' | 'fin'): Promise<void> {
      await tablet.getByRole('link', { name: new RegExp(worker) }).click();
      const keys = tablet.getByRole('group', { name: t('production.workshop.keypad') });
      for (const digit of pin) await keys.getByRole('button', { name: digit, exact: true }).click();
      await expect(tablet.getByRole('heading', { level: 1, name: worker })).toBeVisible();
      const piece = tablet.getByRole('article', { name: number, exact: true });
      await piece.getByRole('button', { name: t('production.station.take') }).click();
      await expect(tablet.getByText(t('production.answers.takenSelf', { number: iso(number) }))).toBeVisible();
      await expectNoSidewaysScroll(tablet);
      await piece.getByRole('button', { name: t('production.station.done', { stage: t(`orders.stages.${next}`) }) }).click();
      await expect(tablet.getByText(t('production.answers.counted', { number: iso(number), stage: t(`orders.stages.${next}`), count: 1 }))).toBeVisible();
      await tablet.getByRole('button', { name: t('production.workshop.lock') }).click();
      await expect(tablet.getByRole('heading', { level: 1, name: t('production.workshop.who') })).toBeVisible();
    }
    await work(people.cutter, '2580', 'sew');
    await work(people.tailor, '3690', 'fin');
    await workshop.close();

    // The owner finishes and irons it, and it passes the quality check: ready.
    await page.goto(`${orderPage}?tab=production`);
    await page.getByRole('button', { name: t('orders.page.production.finish', { stage: t('orders.stages.fin') }) }).click();
    await expect(page.getByText(t('production.answers.next', { number: iso(number), stage: t('orders.stages.qc') }))).toBeVisible();
    await page.getByRole('button', { name: t('orders.page.production.passCheck') }).click();
    await expect(page.getByText(t('production.answers.ready', { number: iso(number) }))).toBeVisible();
    await expectFigures(1, 1, PRICE);

    // The customer collects it with the pickup code, and pays the rest in cash.
    await page.goto(orderPage);
    const line = new RegExp(`^${escaped(`${t('orders.page.pickup')} · ${t('orders.page.code', { code: '#' })}`).replace('#', '(\\d{4})')}$`);
    const code = line.exec((await page.getByText(line).textContent()) ?? '')?.[1];
    if (!code) throw new Error('No pickup code on the order page');
    const handover = page.getByRole('region', { name: t('orders.page.handoverForm.title') });
    await expect(handover.getByLabel(t('orders.page.handoverForm.paidNow'))).toHaveValue(String(PRICE / 200));
    await handover.getByLabel(t('orders.page.handoverForm.code')).fill(code);
    await handover.getByRole('button', { name: t('orders.page.handoverForm.submit') }).click();
    await expect(page).toHaveURL(/\?done=handed&receipt=queued$/);
    await expect(page.getByText(`${t('orders.page.handoverForm.done')} ${t('orders.page.receipt.sentAtHandover')}`)).toBeVisible();
    await expectNoSidewaysScroll(page);

    // The customer had the day's texts: the order confirmed, then ready, then the thank-you with the receipt link.
    await page.getByRole('link', { name: t('orders.page.tabs.customer'), exact: true }).click();
    const texts = page.getByRole('list', { name: t('orders.page.messages.title') }).getByRole('listitem');
    await expect(texts).toHaveCount(3);
    for (const [i, kind] of (['delivered', 'ready', 'confirmed'] as const).entries()) await expect(texts.nth(i)).toContainText(t(`customerMessages.kinds.${kind}`));

    // The invoice is paid, in Finance.
    await page.goto('/finance');
    await expect(page.getByRole('link', { name: 'INV-1' }).filter({ visible: true })).toHaveCount(1);
    // Its state, not the column of what was paid ("Paid" in English too).
    await expect(page.getByText(t('finance.invoices.states.paid'), { exact: true }).filter({ visible: true }).and(page.locator(':not(th)'))).toHaveCount(1);
    await expectNoSidewaysScroll(page);

    // The day's close: the float, the deposit and the rest, all in cash; the count matches.
    await page.getByRole('link', { name: t('finance.tabs.cash') }).click();
    const close = page.getByRole('region', { name: t('finance.cash.count') });
    await close.getByLabel(t('finance.cash.openingFirst')).fill('200');
    await expect(close.getByText(t('finance.cash.expectedLine', { amount: money(200_00 + PRICE) }))).toBeVisible();
    await close.getByLabel(t('finance.cash.counted')).fill(String(200 + PRICE / 100));
    await close.getByLabel(t('finance.cash.kept')).fill('200');
    await close.getByRole('button', { name: t('finance.cash.submit') }).click();
    await expect(page).toHaveURL(/\/finance\?tab=cash&branch=[0-9a-f-]{36}&done=closed$/);
    await expect(page.getByText(t('finance.cash.done'))).toBeVisible();
    await expectNoSidewaysScroll(page);

    // At the end of the day: nothing open, nothing waiting, the week's sales; the activity log keeps the order's day.
    await expectFigures(0, 0, PRICE);
    await page.goto('/settings/activity');
    await expect(page.getByRole('link', { name: t('activity.entries.order.created', { order: iso(number), total: money(PRICE) }) })).toBeVisible();
    await expect(page.getByRole('link', { name: t('activity.entries.order.handedOver', { order: iso(number) }) })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
}
