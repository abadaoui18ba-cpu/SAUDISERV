import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { countText } from '@/components/leads/text';
import { coverLines, periodPriceLines, sectionNames } from '@/components/subscription/packText';
import { Chip } from '@/components/ui/Chip';
import { isFlexible, type Pack } from '@/domain/packs';
import { localName } from '@/i18n/text';

/**
 * Khayt's plans in the console (decision 319), cheapest first and the retired last: each opens on
 * its page, with its prices, what it covers, and the shops on it, which open the shops list on it.
 */
export async function PackTable({ packs, shops, label }: { packs: Pack[]; shops: Map<string, { all: number; paying: number }>; label: string }) {
  const [t, tp, name, locale] = await Promise.all([getTranslations('admin.packs'), getTranslations('packs'), getTranslations('activity.modules'), getLocale()]);
  return (
    <div role="region" aria-label={label} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
      <table className="k-table">
        <thead>
          <tr>
            <th scope="col">{t('name')}</th>
            <th scope="col">{t('price')}</th>
            <th scope="col">{t('covers')}</th>
            <th scope="col">{t('shops')}</th>
          </tr>
        </thead>
        <tbody>
          {packs.map((p) => {
            const line = locale === 'en' ? (p.lineEn ?? p.lineAr) : (p.lineAr ?? p.lineEn);
            const on = shops.get(p.id) ?? { all: 0, paying: 0 };
            const price = periodPriceLines(tp, p.prices, locale);
            return (
              <tr key={p.id} className={p.retired ? 'text-muted' : undefined}>
                <th scope="row" className="min-w-[180px]">
                  <Link href={`/admin/subscription/plans/${p.id}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                    <bdi>{localName(locale, p.nameAr, p.nameEn)}</bdi>
                  </Link>
                  {line ? <span className="mt-0.5 block text-[12.5px] font-normal text-muted">{line}</span> : null}
                  {p.retired || !p.shown || isFlexible(p) ? (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {p.retired ? <Chip>{t('retired')}</Chip> : null}
                      {!p.retired && !p.shown ? <Chip tone="tape">{t('hidden')}</Chip> : null}
                      {isFlexible(p) ? <Chip tone="info">{t('flexible')}</Chip> : null}
                    </span>
                  ) : null}
                </th>
                <td className="min-w-[150px]">
                  {price.length ? (
                    <span className="flex flex-col">
                      {price.map((part) => (
                        <span key={part} className="whitespace-nowrap">
                          {part}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-muted">{tp('onRequest')}</span>
                  )}
                </td>
                <td className="min-w-[260px]">
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13.5px]">
                    {coverLines(tp, p, locale).map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                    {p.modules.length ? <li>{tp('withSections', { names: sectionNames(name, p.modules, locale) })}</li> : null}
                  </ul>
                </td>
                <td className="whitespace-nowrap">
                  {on.all ? (
                    <Link href={`/admin/shops?plan=${p.id}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
                      {t('shopsCount', { count: on.all })}
                    </Link>
                  ) : (
                    <span className="text-muted">{t('shopsCount', { count: 0 })}</span>
                  )}
                  {on.paying ? <span className="block text-[12px] text-muted">{t('paying', { count: countText(on.paying) })}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
