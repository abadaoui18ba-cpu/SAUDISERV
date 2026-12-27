import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { SharedLink } from '@/components/forms/SharedLink';
import { Dates, LeaveChip } from '@/components/modules/team/LeaveTab';
import { payText } from '@/components/modules/team/PeopleTab';
import { dateText, LINK, monthText, MonthGrid, PaperChip, percentText, StateChip, timeOf, type PeopleT } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { isDay, monthOf } from '@/domain/calendar';
import { ibanGroups } from '@/domain/iban';
import { runsPeople } from '@/domain/modules/team/access';
import type { DayRecord } from '@/domain/modules/team/attendance';
import { insuranceRates } from '@/domain/modules/team/insurance';
import { leaveDays, yearlyLeave } from '@/domain/modules/team/leave';
import { heldFrom, sameTerms } from '@/domain/modules/team/terms';
import { formatDay, formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';
import { HAND_MAX_DAYS } from '@/server/modules/team/attendance';
import { personPage } from '@/server/modules/team/files';
import { requireModule } from '@/server/viewer';
import { linkAction, markAction, stopLinkAction, undoMarkAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('title') };
}

const DONE = { saved: 'person.saved', marked: 'today.marked', markUndone: 'person.markUndone', stopped: 'person.stopped' } as const;

/** One person: their contract and pay, papers, phone, attendance this month, leave, advances and payslips. */
export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Partial<Record<'done' | 'day', string | string[]>>> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [person, search, locale, t, roles, team] = await Promise.all([personPage(viewer, (await params).id), searchParams, getLocale(), getTranslations('people'), getTranslations('roles'), getTranslations('team.invite')]);
  if (!person) notFound();
  const file = person.file, today = person.today, money = (n: number) => formatMoney(n, locale), done = typeof search.done === 'string' && search.done in DONE ? DONE[search.done as keyof typeof DONE] : null;
  const late = person.month.filter((d) => d.state === 'late').length, handDay = typeof search.day === 'string' && isDay(search.day) && search.day <= today ? search.day : today;
  const rates = file && insuranceRates(file.insurance, today), left = Boolean(file?.leftOn && file.leftOn < today) || !person.active;
  // A change of their pay that waits for its month.
  const waits = file && !sameTerms(file, file.last) ? heldFrom(file.old) : null;
  return (
    <>
      <BackLink href="/people?tab=people" label={t('title')} />
      <PageHeader
        title={localName(locale, person.nameAr, person.nameEn)} subtitle={`${roles(person.role)} · ${localName(locale, person.branchAr, person.branchEn)}`}
        actions={<ButtonLink href={`/people/${person.id}/edit`} variant={file ? 'secondary' : 'primary'}><Icon name="edit" size={16} />{t(file ? 'person.edit' : 'list.makeFile')}</ButtonLink>}
      />
      {done ? <Note tone="good" icon="check"><span role="status">{t(done)}</span></Note> : null}
      {!file || !rates ? (
        <Card><p className="m-0 text-muted">{t('person.noFile')}</p></Card>
      ) : (
        <>
          <KpiList label={localName(locale, person.nameAr, person.nameEn)}>
            <Kpi label={t('person.attendance', { month: monthText(monthOf(today), locale) })} value={t('days', { count: person.month.filter((d) => d.state === 'present' || d.state === 'late').length })} sub={`${t('states.late')}: ${t('person.lateTimes', { count: late })}`} tone={late > 2 ? 'late' : undefined} />
            <Kpi label={t('person.leaveLeft')} value={person.leaveLeft === null ? '—' : t('days', { count: person.leaveLeft })} sub={file.joinedOn ? t('person.leaveRate', { days: t('days', { count: yearlyLeave(file.joinedOn, today) }) }) : t('person.leaveNone')} />
            <Kpi label={t('person.advanceLeft')} value={person.advanceLeft ? money(person.advanceLeft) : '—'} sub={person.advanceLeft && file.advanceMonthly ? `${t('columns.monthly')}: ${isolate(money(file.advanceMonthly))}` : undefined} />
            <Kpi label={t('person.service')} value={person.service ? money(person.service.full) : '—'} sub={file.joinedOn ? <Link href={`/people/${person.id}/settle`} className={LINK}>{t('person.settle')}</Link> : t('person.leaveNone')} />
          </KpiList>
          <div className="grid items-start gap-4 wide:grid-cols-2">
            <Card title={t('person.contract')} titleId="contract">
              <DefinitionList
                items={[
                  { key: 'pay', term: t('columns.pay'), value: <>{payText(t, file, locale)}{waits ? <small className="block font-normal text-muted">{t('person.payFrom', { month: monthText(waits, locale), pay: payText(t, file.last, locale) })}</small> : null}</> },
                  ...(file.basic ? [{ key: 'basic', term: t('person.basic'), value: money(file.basic) }] : []), ...(file.housing ? [{ key: 'housing', term: t('person.housing'), value: money(file.housing) }] : []), ...(file.other ? [{ key: 'other', term: t('person.other'), value: money(file.other) }] : []),
                  { key: 'id', term: t('person.id'), value: file.idNumber ? ltr(file.idNumber) : <span className="text-late">{t('person.none')}</span> },
                  { key: 'iban', term: t('person.iban'), value: file.iban ? <span dir="ltr" className="text-[13px]">{ibanGroups(file.iban)}</span> : <span className="text-late">{t('person.none')}</span> },
                  { key: 'joined', term: t('person.joined'), value: file.joinedOn ? dateText(file.joinedOn, locale) : <span className="text-late">{t('person.none')}</span> },
                  ...(file.leftOn ? [{ key: 'left', term: t('person.left'), value: dateText(file.leftOn, locale) }] : []),
                  { key: 'insurance', term: t('person.insurance'), value: <>{t(`insurances.${file.insurance}`)}{file.insurance === 'none' ? null : <small className="block font-normal text-muted">{t('insurances.rate', { own: percentText(rates.own), shop: percentText(rates.shop) })}</small>}</> },
                ]}
              />
            </Card>
            <Card title={t('tabs.papers')} titleId="papers" actions={<ButtonLink href={`/people/${person.id}/edit#papers`} size="sm" prefetch={false}>{t('papersTab.renew')}</ButtonLink>}>
              {person.papers.length ? (
                <ul className="m-0 flex list-none flex-col p-0">
                  {person.papers.map((p) => (
                    <li key={p.kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-2 last:border-b-0">
                      <span>{t(`papers.${p.kind}`)}<small className="block text-[12.5px] text-muted">{dateText(p.endsOn, locale)}</small></span>
                      <PaperChip endsOn={p.endsOn} state={p.state} today={today} t={t} />
                    </li>
                  ))}
                </ul>
              ) : <p className="m-0 text-muted">{t('person.noPapers')}</p>}
            </Card>
            {left ? null : (
              <Card title={t('person.phone')} titleId="phone" id="phone" actions={<Chip tone={person.phone === 'used' ? 'good' : person.phone === 'sent' ? 'late' : 'idle'}>{t(`list.phone.${person.phone}`)}</Chip>}>
                <p className="m-0 text-muted">{t(person.phone === 'none' ? 'person.phoneNone' : person.phone === 'sent' ? 'person.phoneSent' : 'person.phoneUsed')}</p>
                <ActionForm action={linkAction.bind(null, person.id, false)} className="flex flex-col items-start gap-2.5">
                  <FormMessage />
                  <SharedLink labels={{ link: t('person.phone'), copy: team('copy'), copied: team('copied'), whatsapp: t('person.linkFor') }} />
                  <SubmitButton variant={person.phone === 'none' ? 'primary' : 'secondary'} size={person.phone === 'none' ? 'md' : 'sm'}>{t(person.phone === 'none' ? 'person.makeLink' : 'person.showLink')}</SubmitButton>
                </ActionForm>
                {person.phone === 'none' ? null : (
                  <details>
                    <summary className="cursor-pointer font-semibold">{t('person.newLink')}</summary>
                    <div className="mt-2 flex flex-col gap-3">
                      <p className="m-0 text-[12.5px] text-muted">{t('person.newLinkWhy')}</p>
                      <ActionForm action={linkAction.bind(null, person.id, true)} className="flex flex-col items-start gap-2.5">
                        <FormMessage />
                        <SharedLink labels={{ link: t('person.phone'), copy: team('copy'), copied: team('copied'), whatsapp: t('person.linkFor') }} />
                        <SubmitButton variant="secondary" size="sm">{t('person.newLink')}</SubmitButton>
                      </ActionForm>
                      <ActionForm action={stopLinkAction.bind(null, person.id)} className="flex flex-col items-start gap-2.5">
                        <FormMessage />
                        <SubmitButton variant="danger" size="sm">{t('person.stopLink')}</SubmitButton>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </Card>
            )}
            <Card title={t('person.attendance', { month: monthText(monthOf(today), locale) })} titleId="attendance" id="hand">
              {file.attends ? <MonthGrid days={person.month} t={t} /> : <p className="m-0 text-muted">{t('list.notFollowed')}</p>}
              {file.attends && !person.since && !left ? <p className="m-0 text-[12.5px] text-muted">{t('person.unbegun')}</p> : null}
              {person.marks.length ? (
                <details open={search.done === 'marked' || search.done === 'markUndone' || undefined}>
                  <summary className="cursor-pointer font-semibold">{t('person.marks')}</summary>
                  <ul className="m-0 mt-2 flex max-h-80 list-none flex-col overflow-y-auto p-0">
                    {person.marks.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-1.5 last:border-b-0">
                        <span className="min-w-0 flex-1">
                          <span className={m.undone ? 'text-muted line-through' : undefined}>{t(`person.${m.kind}`)} {timeOf(m.at)}</span>
                          <small className="block text-[12.5px] text-muted">{[formatDay(m.day, locale), t(`via.${m.via}`), ...(m.distance === null ? [] : [t('today.metres', { metres: isolate(formatMetres(m.distance * 100, locale)) })])].join(' · ')}</small>
                        </span>
                        {m.undone ? <Chip>{t('person.undone')}</Chip> : (
                          <ActionForm action={undoMarkAction.bind(null, m.id, person.id)} className="flex flex-col items-end gap-2">
                            <FormMessage />
                            <SubmitButton variant="quiet" size="sm" label={`${t('person.undoMark')}: ${t(`person.${m.kind}`)} ${formatDay(m.day, locale)} ${timeOf(m.at)}`}>{t('person.undoMark')}</SubmitButton>
                          </ActionForm>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : <p className="m-0 text-[12.5px] text-muted">{t('person.marksNone', { days: t('days', { count: HAND_MAX_DAYS }) })}</p>}
              <DayNote records={person.days} day={handDay} locale={locale} t={t} />
              {file.attends ? (
                <ActionForm action={markAction.bind(null, person.id)} className="flex flex-col gap-3 border-t border-line pt-3">
                  <h3 className="m-0 text-[14px] font-bold">{t('person.byHand')}</h3>
                  <div className="grid gap-3 wide:grid-cols-3">
                    <SelectField name="kind" label={t('person.markKind')} options={[{ value: 'in', label: t('person.in') }, { value: 'out', label: t('person.out') }]} defaultValue="in" />
                    <TextField name="day" label={t('person.markDay')} type="date" defaultValue={handDay} max={today} />
                    <TextField name="time" label={t('person.markTime')} type="time" />
                  </div>
                  <FormMessage />
                  <SubmitButton variant="secondary" className="self-start">{t('person.markSave')}</SubmitButton>
                </ActionForm>
              ) : null}
            </Card>
            <Card
              title={t('tabs.leave')} titleId="leave"
              actions={left ? null : <span className="flex flex-wrap gap-2"><ButtonLink href={`/people/leave/new?person=${person.id}`} size="sm" prefetch={false}>{t('person.newLeave')}</ButtonLink><ButtonLink href={`/people/advances/new?person=${person.id}`} size="sm" prefetch={false}>{t('person.newAdvance')}</ButtonLink></span>}
            >
              {person.leaves.length || person.advances.length ? (
                <ul className="m-0 flex list-none flex-col p-0">
                  {person.leaves.filter((l) => l.state !== 'cancelled').slice(0, 6).map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-4 border-b border-line py-2 last:border-b-0"><Dates leave={{ ...l, days: leaveDays(l) }} locale={locale} t={t} /><LeaveChip leave={l} today={today} t={t} /></li>
                  ))}
                  {person.advances.filter((a) => !a.corrected && !a.correction).slice(0, 6).map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-4 border-b border-line py-2 last:border-b-0">
                      <span>{t(a.kind === 'given' ? 'advances.given' : a.kind === 'back' ? 'advances.paidBack' : 'slip.instalment')}<small className="block text-[12.5px] text-muted">{dateText(a.day, locale)}</small></span>
                      <span className="whitespace-nowrap [font-variant-numeric:tabular-nums]">{money(a.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="m-0 text-muted">{t('leave.none')} {t('advances.none')}</p>}
            </Card>
            <Card title={t('person.slips')} titleId="slips">
              {person.payslips.length ? (
                <ul className="m-0 flex list-none flex-col p-0">
                  {person.payslips.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-2 last:border-b-0">
                      <Link href={`/people/slips/${s.id}`} prefetch={false} className={LINK}>{monthText(s.month, locale)}</Link>
                      <span className="flex items-center gap-3"><span className="[font-variant-numeric:tabular-nums]">{money(s.net)}</span>{s.paidOn ? <Chip tone="good">{t('pay.paidOn', { date: dateText(s.paidOn, locale) })}</Chip> : <Chip tone="late">{t('pay.unpaid')}</Chip>}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="m-0 text-muted">{t('person.slipsNone')}</p>}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

/** How the day that the form is about stands now. */
function DayNote({ records, day, locale, t }: { records: DayRecord[]; day: string; locale: string; t: PeopleT }) {
  const record = records.find((r) => r.day === day);
  return record ? <p className="m-0 flex flex-wrap items-center gap-2 text-[13px]">{formatDay(day, locale)} <StateChip record={record} t={t} /></p> : null;
}
