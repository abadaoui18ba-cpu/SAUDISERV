import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Tape } from '@/components/orders/Tape';
import { iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

export const TAKE_STEPS = ['customer', 'measure', 'design', 'order'] as const;
export type TakeStep = (typeof TAKE_STEPS)[number];

/**
 * One of the phone's four steps (prototype/mobile.js): the way back, the step and its name, the
 * way out, and the yellow tape for how far along it is. The step puts its main action at the
 * foot of the screen (TakeFoot), within the thumb's reach.
 */
export async function TakeFrame({ step, back, done = false, children }: { step: TakeStep; back: string; done?: boolean; children: ReactNode }) {
  const t = await getTranslations('phoneOrder');
  const position = TAKE_STEPS.indexOf(step) + 1;
  const count = TAKE_STEPS.length;
  const name = t(`steps.${step}`);
  return (
    <>
      <header data-take-header="" className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-[560px] items-center gap-2.5 px-4 pt-3 pb-2.5">
          <Link href={back} aria-label={t('back')} className={iconButtonClass('secondary', 'wide:size-10')}>
            <Icon name="prev" className="rtl:-scale-x-100" />
          </Link>
          <div className="min-w-0 flex-1">
            <small className="block text-[11.5px] text-muted">{t('step', { step: position, count })}</small>
            <h1 className="m-0 truncate font-display text-xl leading-tight font-semibold">{name}</h1>
          </div>
          <Link href="/" aria-label={t('close')} className={iconButtonClass('secondary', 'wide:size-10')}>
            <Icon name="x" />
          </Link>
        </div>
        <div className="mx-auto w-full max-w-[560px] px-[18px] pb-2.5">
          <Tape value={position / count} tone={done ? 'good' : undefined} label={t('progress', { step: position, count, name })} className="h-2.5" />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-3 px-4 pt-3.5 outline-none">
        {children}
      </main>
    </>
  );
}
