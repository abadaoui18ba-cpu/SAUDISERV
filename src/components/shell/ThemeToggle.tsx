'use client';

import { saveThemeAction } from '@/app/actions/preferences';
import { Icon } from '@/components/ui/Icon';
import { THEME_COOKIE } from '@/i18n/config';

/**
 * Switches between light and dark at once. The choice is kept in a cookie, so the next page
 * loads in it, and on the account when signed in, so the person's other devices follow.
 */
export function ThemeToggle({ label }: { label: string }) {
  function toggle() {
    const root = document.documentElement;
    const current = root.dataset.theme ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    void saveThemeAction(next).catch(() => undefined);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      className="inline-grid size-10 flex-none cursor-pointer place-items-center rounded-full border border-line bg-surface text-ink hover:bg-surface-2 max-wide:size-11"
    >
      <Icon name="sun" />
    </button>
  );
}
