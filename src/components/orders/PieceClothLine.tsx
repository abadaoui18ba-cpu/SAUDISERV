import type { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { PieceCloth } from '@/server/modules/registry';

type T = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

export const CLOTH_TONE: Record<PieceCloth['state'], ChipTone> = { ask: 'late', held: 'good', short: 'bad', cut: 'good', unsaid: 'late', own: 'info', none: 'idle' };

/** On an order: what it is made from and where that stands, with the way to its page in the stock for those who open it. */
export function PieceClothLine({ cloth: c, href, locale, t }: { cloth: PieceCloth; href: string | null; locale: string; t: T }) {
  const parts: string[] = [];
  if (c.own) parts.push(isolate(c.own.what), formatMetres(c.own.cm, locale));
  else {
    if (c.cloth) parts.push(isolate(localName(locale, c.cloth.nameAr, c.cloth.nameEn)));
    if (c.cm !== null) parts.push(formatMetres(c.cm, locale));
    if (c.rolls.length) parts.push(t('page.cloth.rolls', { count: c.rolls.length, numbers: c.rolls.map((r) => r.number).join(locale === 'en' ? ', ' : '، ') }));
  }
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {parts.length ? <span className="[font-variant-numeric:tabular-nums]">{parts.join(' · ')}</span> : null}
      <Chip tone={CLOTH_TONE[c.state]}>{t(`page.cloth.states.${c.state}`)}</Chip>
      {href ? (
        <Link href={href} className="font-semibold text-info underline underline-offset-[3px]">
          {t(c.state === 'ask' ? 'page.cloth.say' : 'page.cloth.open')}
        </Link>
      ) : null}
    </span>
  );
}
