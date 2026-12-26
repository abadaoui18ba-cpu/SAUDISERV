'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { isolate } from '@/i18n/text';

/** Whether something was typed in a form's fields: what is only looked for isn't. */
const typedIn = (form: HTMLElement | null) => [...(form?.querySelectorAll<HTMLInputElement>('input:not([type="hidden"], [type="search"])') ?? [])].some((i) => i.value.trim() !== '');

/**
 * The branch that a page's form (`of`, its id) is for. Another one is shown in the same page, so a basket or a delivery
 * that was typed stays. What was counted is of one branch's shelves alone (`alone`): with some of it typed, the page asks
 * before it goes. The form waits meanwhile: what is sent is for the branch that is seen.
 */
export function BranchChoice({ of, page, keep = {}, value, options, alone = false }: {
  of: string;
  /** The page's address, and what it says beside the branch */
  page: string;
  keep?: Record<string, string | number | null | undefined>;
  value: string;
  options: { value: string; label: string }[];
  alone?: boolean;
}) {
  const t = useTranslations('retail.fields');
  const router = useRouter();
  const select = useRef<HTMLSelectElement>(null);
  const [asks, setAsks] = useState<string | null>(null);
  const [going, start] = useTransition();
  useEffect(() => {
    const form = document.getElementById(of);
    if (!form || !going) return;
    form.inert = true;
    return () => { form.inert = false; };
  }, [going, of]);
  const name = (id: string) => isolate(options.find((o) => o.value === id)?.label ?? '');
  const go = (branch: string) => {
    setAsks(null);
    if (select.current) select.current.value = branch;
    const query = new URLSearchParams([...Object.entries(keep), ['branch', branch] as const].flatMap(([key, v]) => (v === null || v === undefined || v === '' ? [] : [[key, String(v)]])));
    start(() => router.replace(`${page}?${query}`, { scroll: false }));
  };
  return (
    <>
      <label className="flex max-w-full min-w-0 items-center gap-2 text-[12.5px] font-semibold text-muted">
        <span className="flex-none">{t('branch')}</span>
        <select
          key={value}
          ref={select}
          defaultValue={value}
          aria-busy={going || undefined}
          onChange={(e) => {
            const branch = e.currentTarget.value;
            if (!alone || !typedIn(document.getElementById(of))) return go(branch);
            e.currentTarget.value = value;
            setAsks(branch);
          }}
          className="min-h-10 min-w-0 cursor-pointer rounded-lg border border-line bg-surface px-2.5 text-sm font-normal text-ink aria-busy:opacity-60 max-wide:min-h-11 max-wide:text-base"
        >
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {/* On a line of its own under the page's title, which stays where it is. */}
      {asks ? (
        <Note className="basis-full wide:items-center">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span role="alert">{t('branchTyped', { branch: name(value) })}</span>
            <span className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setAsks(null)}>{t('branchStay')}</Button>
              <Button size="sm" variant="quiet" onClick={() => go(asks)}>{t('branchGo', { branch: name(asks) })}</Button>
            </span>
          </span>
        </Note>
      ) : null}
    </>
  );
}
