import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, RadioCards, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { monthText, nameOf } from '@/components/modules/team/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsPeople } from '@/domain/modules/team/access';
import { WORKER_LANGUAGES } from '@/domain/modules/team/file';
import { INSURANCES } from '@/domain/modules/team/insurance';
import { PAPERS } from '@/domain/modules/team/papers';
import { LANGUAGE_NAMES } from '@/domain/modules/team/words';
import { personPage } from '@/server/modules/team/files';
import { requireModule } from '@/server/viewer';
import { savePersonAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('people'))('person.edit') };
}

/** An amount as it is typed: "1500", "1500.50". */
const typedMoney = (halalas: number | null | undefined): string => (halalas ? String(halalas / 100) : '');
/** What the workshop's work is usually paid by. */
const BY_THE_PIECE: readonly string[] = ['cutter', 'tailor', 'embroiderer', 'finisher'];

/** A person's file: how they are paid, who they are, when they joined, and when their papers end. */
export default async function EditPersonPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('team');
  if (!runsPeople(viewer.role)) notFound();
  const [person, locale, t] = await Promise.all([personPage(viewer, (await params).id), getLocale(), getTranslations('people')]);
  if (!person) notFound();
  const f = person.file, last = f?.last, today = person.today, money = { inputMode: 'decimal', dir: 'ltr', autoComplete: 'off', maxLength: 12 } as const;
  return (
    <>
      <BackLink href={f ? `/people/${person.id}` : '/people?tab=people'} label={f ? nameOf(person, locale) : t('title')} />
      <PageHeader title={t('file.title', { name: nameOf(person, locale) })} subtitle={t('file.lead')} />
      <ActionForm action={savePersonAction.bind(null, person.id)} className="flex flex-col gap-4">
        <Card title={t('file.sections.pay')} titleId="pay" className="group/pay">
          <RadioCards
            name="pay" legend={t('file.pay')} defaultValue={last?.pay ?? (BY_THE_PIECE.includes(person.role) ? 'piece' : 'month')}
            options={[{ value: 'month', label: t('file.month'), hint: t('file.monthHint') }, { value: 'piece', label: t('file.piece'), hint: t('file.pieceHint') }]}
          />
          <div className="hidden group-has-[[name=pay][value=piece]:checked]/pay:block">
            <TextField name="rate" label={t('file.rate')} hint={t('file.rateHint')} defaultValue={typedMoney(last?.rate)} {...money} className="max-w-[320px]" />
          </div>
          <div className="grid gap-4 wide:grid-cols-3">
            <TextField name="basic" label={t('file.basic')} defaultValue={typedMoney(last?.basic)} {...money} />
            <TextField name="housing" label={t('file.housing')} optional defaultValue={typedMoney(last?.housing)} {...money} />
            <TextField name="other" label={t('file.other')} optional defaultValue={typedMoney(last?.other)} {...money} />
          </div>
          {person.payFrom ? <SelectField name="payFrom" label={t('file.payFrom')} hint={t('file.payFromHint')} options={person.payFrom.map((m) => ({ value: m, label: monthText(m, locale) }))} defaultValue={person.payFrom[0]} className="max-w-[420px]" /> : null}
        </Card>
        <Card title={t('file.sections.contract')} titleId="contract">
          <div className="grid gap-4 wide:grid-cols-2">
            <TextField name="idNumber" label={t('file.idNumber')} hint={t('file.idHint')} optional defaultValue={f?.idNumber} inputMode="numeric" dir="ltr" autoComplete="off" maxLength={14} />
            <TextField name="iban" label={t('file.iban')} hint={t('file.ibanHint')} optional defaultValue={f?.iban} dir="ltr" autoComplete="off" autoCapitalize="characters" maxLength={34} />
            <TextField name="joinedOn" label={t('file.joinedOn')} optional type="date" defaultValue={f?.joinedOn} max={today} />
            <TextField name="leftOn" label={t('file.leftOn')} hint={t('file.leftHint')} optional type="date" defaultValue={f?.leftOn} />
          </div>
          <RadioCards name="insurance" legend={t('file.insurance')} defaultValue={last?.insurance ?? 'foreign'} options={INSURANCES.map((k) => ({ value: k, label: t(`insurances.${k}`), hint: t(`insurances.${k}Hint`) }))} />
        </Card>
        <Card title={t('file.sections.work')} titleId="work">
          <CheckboxField name="attends" label={t('file.attends')} hint={t('file.attendsHint')} defaultChecked={f?.attends ?? true} />
          <div className="grid gap-4 wide:grid-cols-2">
            <SelectField name="language" label={t('file.language')} options={WORKER_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] }))} defaultValue={f?.language ?? 'ar'} />
            <TextField name="leaveLeft" label={t('file.leaveLeft')} hint={t('file.leaveHint')} optional defaultValue={f?.opening ? String(f.opening.days) : ''} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={6} />
          </div>
        </Card>
        <Card id="papers" title={t('file.papers')} titleId="papers-title">
          <p className="m-0 text-muted">{t('file.papersHint')}</p>
          <div className="grid gap-4 wide:grid-cols-3">
            {PAPERS.map((k) => <TextField key={k} name={`paper:${k}`} label={t(`papers.${k}`)} type="date" defaultValue={person.papers.find((p) => p.kind === k)?.endsOn} />)}
          </div>
        </Card>
        <FormMessage />
        <SubmitButton className="self-start">{t('file.save')}</SubmitButton>
      </ActionForm>
    </>
  );
}
