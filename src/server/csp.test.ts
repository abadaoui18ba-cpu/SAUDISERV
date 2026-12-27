import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, isPrintedDocument, newNonce } from './csp';

describe('content security policy', () => {
  it('lets only the scripts with the page nonce run, and nothing frame a page', () => {
    const policy = contentSecurityPolicy('abc123==', { dev: false, https: true });
    const directives = Object.fromEntries(policy.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1).join(' ')]));
    expect(directives['script-src']).toBe("'self' 'nonce-abc123=='");
    expect(directives).toMatchObject({
      'default-src': "'self'",
      'object-src': "'none'",
      'base-uri': "'none'",
      'form-action': "'self'",
      'frame-ancestors': "'none'",
      'connect-src': "'self'",
      // The guide's film, once played, and nothing else (decision 511).
      'frame-src': 'https://www.youtube-nocookie.com',
      'img-src': "'self' data: blob:",
      'upgrade-insecure-requests': '',
    });
    expect(policy).not.toContain('unsafe-eval');
  });

  it('allows eval only in development, and upgrades requests only over https', () => {
    const dev = contentSecurityPolicy('n', { dev: true, https: false });
    expect(dev).toContain("script-src 'self' 'nonce-n' 'unsafe-eval';");
    expect(dev).not.toContain('upgrade-insecure-requests');
  });

  it('makes a new nonce of 128 bits each time', () => {
    const a = newNonce();
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
    expect(newNonce()).not.toBe(a);
  });

  it('knows the printed documents from the pages', () => {
    for (const path of ['/invoices/1001', '/orders/A-1042/tag', '/orders/A-1042/sheet', '/orders/A-1042/receipt', '/stock/labels', '/r/tok3n/invoice', '/r/tok3n/logo']) {
      expect(isPrintedDocument(path), path).toBe(true);
    }
    for (const path of ['/', '/orders', '/orders/A-1042', '/orders/new', '/invoices', '/r/tok3n', '/l/tok3n', '/privacy', '/orders/A-1042/tag/x', '/stock', '/stock/labels/x']) {
      expect(isPrintedDocument(path), path).toBe(false);
    }
  });
});
