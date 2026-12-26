import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Rows } from '@/components/ui/Rows';
import type { PersonFile } from '@/server/modules/team/load';
import type { PersonRow } from '@/server/modules/team/files';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { dateText, LINK, MonthGrid, nameOf, Who, type PeopleT, type TabProps } from './text';

/** How somebody is paid, in a line. */
export function payText(t: PeopleT, file: Pick<PersonFile, 'pay' | 'basic' | 'housing' | 'other'>, rate: number | null, locale: string): string {
  const fixed = file.basic + file.housing + file.other, money = (n: number) => isolate(formatMoney(n, locale));
  if (file.pay === 'month') return t('list.month', { amount: money(fixed) });
  if (!rate) return t('list.noRate');
  return fixed ? t('list.pieceBasic', { rate: money(rate), amount: money(fixed) }) : t('list.piece', { rate: money(rate) });
}

const PHONE_TONE: Record<PersonRow['phone'], ChipTone> = { none: 'idle', sent: 'late', used: 'good' };

/** Everybody of the team, with how they are paid, their month so far, and whether their phone checks in. */
export async function PeopleTab({ people, today, locale, t }: TabProps & { people: PersonRow[]; today: string }) {
  const tr = await getTranslations('roles');
  return (
    <>
      <Rows
        label={t('tabs.people')}
        columns={[
          { key: 'person', head: t('columns.person') }, { key: 'branch', head: t('columns.branch') }, { key: 'pay', head: t('columns.pay') }, { key: 'month', head: t('columns.month') }, { key: 'phone', head: t('columns.phone') },
        ]}
        rows={people.map((p) => ({
          key: p.id,
          name: <Who person={p} locale={locale} role={tr(p.role)} href={<Link href={`/people/${p.id}`} className={`${LINK} font-semibold`}><bdi>{localName(locale, p.nameAr, p.nameEn)}</bdi></Link>} />,
          cells: [
            <bdi key="branch">{localName(locale, p.branchAr, p.branchEn)}</bdi>,
            p.file ? payText(t, p.file, p.pieceRate, locale) : <span key="none" className="text-muted">—</span>,
            !p.file ? <span key="nothing" className="text-muted">—</span> : p.file.attends ? <MonthGrid key="grid" days={p.month} t={t} /> : <span key="not" className="text-[12.5px] text-muted">{t('list.notFollowed')}</span>,
          ],
          chip: !p.active ? <Chip>{t('list.off')}</Chip> : p.file?.leftOn && p.file.leftOn < today ? <Chip>{t('list.left', { date: dateText(p.file.leftOn, locale) })}</Chip> : p.file ? <Chip tone={PHONE_TONE[p.phone]}>{t(`list.phone.${p.phone}`)}</Chip> : <Chip tone="late">{t('list.noFile')}</Chip>,
          action: p.file ? null : (
            <ButtonLink href={`/people/${p.id}/edit`} size="sm" variant="primary" prefetch={false} aria-label={`${t('list.makeFile')}: ${nameOf(p, locale)}`}>
              {t('list.makeFile')}
            </ButtonLink>
          ),
        }))}
        fit
      />
      <p className="m-0 text-[12.5px] text-muted">
        <Link href="/settings/team" className={LINK}>{t('list.team')}</Link>
      </p>
    </>
  );
}
