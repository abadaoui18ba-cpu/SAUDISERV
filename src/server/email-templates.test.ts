import { describe, expect, it } from 'vitest';
import { confirmationEmail, resetEmail } from './email-templates';

const SITE = 'usekhayt.com';
const URL_ = 'https://usekhayt.com/password/AbC_dEf-123?x=1&y=2';
const LINK = 'https://usekhayt.com/confirm/link/0193f3c2a1b47c00a1b2c3d4e5f60718AbC_dEf-123';

describe('the email with a code', () => {
  it('is in Arabic, right to left, with the code in its subject, its markup and its text', () => {
    const email = confirmationEmail({ locale: 'ar', code: '042917', url: LINK, name: 'ماجد', site: SITE });
    expect(email.subject).toBe('رمز التأكيد في خيط: 042917');
    expect(email.html).toMatch(/^<!doctype html>\n<html lang="ar" dir="rtl">/);
    expect(email.html).toContain('>042917</span>');
    expect(email.html).toContain('مرحباً ماجد،');
    expect(email.html).toContain('15 دقيقة');
    expect(email.text).toContain('\n\n042917\n\n');
    expect(email.text).toContain(SITE);
  });

  it('has a button that confirms in one click, linked twice, after the code (decision 301)', () => {
    const email = confirmationEmail({ locale: 'ar', code: '042917', url: LINK, name: null, site: SITE });
    expect(email.html.match(new RegExp(`href="${LINK}"`, 'g'))).toHaveLength(2);
    expect(email.html).toContain('>أكّد بريدي الإلكتروني</a>');
    expect(email.html.indexOf('042917')).toBeLessThan(email.html.indexOf(LINK));
    expect(email.text).toContain(`\n\n${LINK}\n\n`);
    expect(email.text.indexOf('042917')).toBeLessThan(email.text.indexOf(LINK));
  });

  it('is in English, left to right, and greets without a name when the account has none', () => {
    const email = confirmationEmail({ locale: 'en', code: '000123', url: LINK, name: null, site: SITE });
    expect(email.subject).toBe('Your Khayt code: 000123');
    expect(email.html).toContain('<html lang="en" dir="ltr">');
    expect(email.text.startsWith('Hello,\n\n')).toBe(true);
    expect(email.text).toContain('The code and the button work once, within 15 minutes.');
  });

  it('escapes what a person typed', () => {
    const email = confirmationEmail({ locale: 'en', code: '123456', url: LINK, name: '<img src=x onerror=alert(1)> & co', site: SITE });
    expect(email.html).not.toContain('<img');
    expect(email.html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; co');
  });
});

describe('the email with a link to choose a new password', () => {
  it('links the address twice, escaped, and keeps the email address left to right inside Arabic', () => {
    const email = resetEmail({ locale: 'ar', url: URL_, email: 'owner@example.com', name: null, site: SITE });
    expect(email.subject).toBe('اختر كلمة مرور جديدة لحسابك في خيط');
    expect(email.html.match(/href="https:\/\/usekhayt\.com\/password\/AbC_dEf-123\?x=1&amp;y=2"/g)).toHaveLength(2);
    expect(email.html).toContain('طُلبت كلمة مرور جديدة لحساب <span dir="ltr" style="unicode-bidi:isolate;">owner@example.com</span> في خيط.');
    expect(email.html).toContain('ساعة واحدة');
    expect(email.text).toContain(`\n\n${URL_}\n\n`);
    expect(email.text).toContain('owner@example.com');
  });

  it('says in English that saving the password signs every device out', () => {
    const email = resetEmail({ locale: 'en', url: URL_, email: 'owner@example.com', name: 'Majid', site: SITE });
    expect(email.text.startsWith('Hello Majid,\n\n')).toBe(true);
    expect(email.text).toContain('The link works once, within 1 hour. Saving the new password signs out every device.');
    expect(email.html).not.toContain('\uE000');
  });
});
