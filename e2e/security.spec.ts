import { signInAsDemoOwner } from './support/flows';
import { expect, test } from './support/test';

test.describe('the security headers', () => {
  test('give each page a Content-Security-Policy with a new nonce, and keep out a script slipped into a page', async ({ page, browser }) => {
    const first = await page.goto('/sign-in');
    const policy = first!.headers()['content-security-policy']!;
    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]{22}=='[;\s]/);
    for (const directive of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"]) expect(policy).toContain(directive);
    expect(first!.headers()).toMatchObject({
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
    });
    const again = await page.goto('/sign-in');
    expect(again!.headers()['content-security-policy']).not.toBe(policy);

    // Scripts slipped into the page (as one hidden in a customer's name would be) never run: in its
    // HTML, in an attribute, or made by a script. Its own page, not watched: the policy is meant to refuse them.
    const other = await browser.newPage();
    await other.route('**/sign-in', async (route) => {
      const served = await route.fetch();
      const body = (await served.text()).replace('</body>', '<script>document.body.dataset.html = "ran"</script><img src="data:," onerror="document.body.dataset.attribute = \'ran\'"></body>');
      await route.fulfill({ response: served, body });
    });
    await other.goto('/sign-in');
    await expect(other.getByRole('heading', { level: 1 })).toBeVisible();
    const ran = await other.evaluate(async () => {
      const script = document.createElement('script');
      script.textContent = 'document.body.dataset.made = "ran"';
      document.body.append(script);
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { ...document.body.dataset };
    });
    expect(ran).toEqual({});
    await other.close();
  });

  test('let the signed-in pages load with nothing refused', async ({ page, context, baseURL }) => {
    await signInAsDemoOwner(context, baseURL);
    for (const path of ['/', '/dashboard', '/customers', '/studio', '/orders', '/board', '/fittings', '/finance', '/settings', '/settings/activity', '/settings/team', '/take', '/account']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBeLessThan(400);
      await page.waitForLoadState('load');
    }
  });
});
