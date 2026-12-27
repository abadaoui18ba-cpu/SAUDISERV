import type { getTranslations } from 'next-intl/server';
import { Note } from '@/components/ui/Note';
import { formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { PieceCloth } from '@/server/modules/registry';
import { PieceInput, PieceSelect } from './forms';

type T = Awaited<ReturnType<typeof getTranslations<'production'>>>;

/** Back with the cutter, for more cloth: what it was cut from, as far as anybody said. */
const cutBefore = (c: PieceCloth): boolean => c.state === 'cut' || c.state === 'unsaid';

/** On the cutter's card: which roll to cut the order from, or what stands in the way (decisions 409 to 411). */
export function CutCloth({ cloth: c, locale, t }: { cloth: PieceCloth; locale: string; t: T }) {
  const metres = (cm: number) => isolate(formatMetres(cm, locale));
  if (c.state === 'own') return <Note tone="late">{c.own ? t('cloth.own', { what: isolate(c.own.what), metres: metres(c.own.cm) }) : t('cloth.ownUnsaid')}</Note>;
  if (c.state === 'none') return <Note tone="late">{t('cloth.none')}</Note>;
  const name = c.cloth ? localName(locale, c.cloth.nameAr, c.cloth.nameEn) : null;
  const head = !cutBefore(c) ? 'cloth.from' : c.rolls.length ? 'cloth.cutFrom' : 'cloth.before';
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-xs font-semibold text-muted">{t(head)}</p>
      {name ? (
        <p className="m-0 font-semibold">
          <bdi>{name}</bdi>
        </p>
      ) : null}
      {c.rolls.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {c.rolls.map((r) => (
            <li key={r.number} className="rounded-md border border-line bg-surface-2 px-3 py-1.5">
              <b className="text-base">{t('cloth.roll', { number: r.number })}</b>{' '}
              <span className="font-semibold [font-variant-numeric:tabular-nums]">{metres(r.cm)}</span>
              {r.lot ? <small className="block text-[11.5px] text-muted">{t('cloth.lot', { lot: isolate(r.lot) })}</small> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {c.state === 'ask' ? <Note tone="late">{t('cloth.ask')}</Note> : null}
      {c.state === 'short' ? <Note tone="bad">{t('cloth.short', { count: c.missing })}</Note> : null}
      {c.state === 'held' && c.lots > 1 ? <Note tone="late">{t('cloth.lots')}</Note> : null}
    </div>
  );
}

/** Sent with "Done": what the card showed, and the roll the cutter names when it was another one. */
export function CutRoll({ cloth: c, locale, t }: { cloth: PieceCloth; locale: string; t: T }) {
  const again = cutBefore(c);
  const open = !again && !c.said;
  const many = new Set(c.others.map((r) => r.nameAr)).size > 1;
  const options = c.others.map((r) => ({
    value: String(r.number),
    label: [t('cloth.roll', { number: r.number }), many ? localName(locale, r.nameAr, r.nameEn) : null, r.lot ? t('cloth.lot', { lot: r.lot }) : null, formatMetres(r.cm, locale)].filter(Boolean).join(' · '),
  }));
  return (
    <>
      <input type="hidden" name="said" value={c.said} />
      {options.length ? (
        <details open={open} className="min-w-0">
          <summary className="inline-flex min-h-[34px] cursor-pointer items-center font-semibold text-ink underline underline-offset-4 max-wide:min-h-11">{t(again ? 'cloth.more' : c.said ? 'cloth.other' : 'cloth.which')}</summary>
          <div className="mt-1 flex flex-wrap items-start gap-2">
            <PieceSelect name="roll" label={t('cloth.rollLabel')} options={[{ value: '', label: t('cloth.chooseRoll') }, ...options]} defaultValue="" />
            <PieceInput name="metres" label={t('cloth.metresLabel')} inputMode="decimal" maxLength={8} className="w-[120px]" />
          </div>
        </details>
      ) : null}
    </>
  );
}
