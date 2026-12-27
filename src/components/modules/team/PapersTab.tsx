import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Rows } from '@/components/ui/Rows';
import { localName } from '@/i18n/text';
import type { PapersBoard } from '@/server/modules/team/files';
import { dateText, LINK, nameOf, PaperChip, Who, type TabProps } from './text';

/** The papers that end within two months, the first to end at the top; then everybody's. */
export function PapersTab({ board, locale, t }: TabProps & { board: PapersBoard }) {
  const soon = board.people.flatMap((p) => p.papers.filter((x) => x.state !== 'fine').map((x) => ({ ...x, person: p }))).sort((a, b) => (a.endsOn < b.endsOn ? -1 : 1));
  const all = board.people.filter((p) => p.papers.length);
  return (
    <>
      <section className="flex flex-col gap-2.5" aria-labelledby="papers-soon">
        <h2 id="papers-soon" className="m-0 text-[15px] font-bold">{t('papersTab.soon')}</h2>
        {soon.length ? (
          <Rows
            label={t('papersTab.soon')}
            columns={[{ key: 'person', head: t('columns.person') }, { key: 'paper', head: t('tabs.papers') }, { key: 'day', head: t('columns.dates') }, { key: 'state', head: t('columns.state') }]}
            rows={soon.map((x) => ({
              key: `${x.person.id}-${x.kind}`, name: <Who person={x.person} locale={locale} />, cells: [t(`papers.${x.kind}`), dateText(x.endsOn, locale)], chip: <PaperChip endsOn={x.endsOn} state={x.state} today={board.today} t={t} />,
              action: <ButtonLink href={`/people/${x.person.id}/edit#papers`} size="sm" prefetch={false} aria-label={`${t('papersTab.renew')}: ${t(`papers.${x.kind}`)}, ${nameOf(x.person, locale)}`}>{t('papersTab.renew')}</ButtonLink>,
            }))}
            fit
          />
        ) : (
          <Card><p className="m-0 text-muted">{all.length ? t('papersTab.soonNone') : t('papersTab.none')}</p></Card>
        )}
        <p className="m-0 text-[12.5px] text-muted">{t('papersTab.note')}</p>
      </section>
      {all.length ? (
        <section className="flex flex-col gap-2.5" aria-labelledby="papers-all">
          <h2 id="papers-all" className="m-0 text-[15px] font-bold">{t('papersTab.all')}</h2>
          <ul className="m-0 grid list-none gap-3 p-0 wide:grid-cols-3">
            {all.map((p) => (
              <li key={p.id} className="min-w-0">
                <Card title={<Link href={`/people/${p.id}`} className={LINK}><bdi>{localName(locale, p.nameAr, p.nameEn)}</bdi></Link>} titleId={`papers-${p.id}`} className="h-full">
                  <dl className="m-0 flex flex-col">
                    {p.papers.map((x) => (
                      <div key={x.kind} className="flex justify-between gap-4 border-b border-line py-1.5 last:border-b-0">
                        <dt className="text-muted">{t(`papers.${x.kind}`)}</dt>
                        <dd className={`m-0 text-end ${x.state === 'ended' ? 'font-semibold text-bad' : x.state === 'soon' ? 'font-semibold text-late' : ''}`}>{dateText(x.endsOn, locale)}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
