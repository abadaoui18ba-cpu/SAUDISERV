import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { AddressFields } from '@/components/modules/einv/AddressFields';
import { kindText, reasonText, StateChip } from '@/components/modules/einv/text';
import { CustomerName } from '@/components/orders/CustomerName';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { mayHandOver } from '@/domain/modules/einv/rules';
import { orderNumber } from '@/domain/order';
import { canManageShop, canOpen } from '@/domain/roles';
import { formatDateTime, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { einvDetail } from '@/server/modules/einv/documents';
import { requireModule } from '@/server/viewer';
import { fixAction } from '../actions';

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ done?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await getTranslations('einv'))('title')} ${isolate((await params).number)}` };
}

/** One invoice at ZATCA: where it stands and why, what puts it right, and the technical record. */
export default async function EinvInvoicePage({ params, searchParams }: Props) {
  const viewer = await requireModule('einv');
  if (!canOpen(viewer.role, 'finance')) notFound();
  const [invoice, { done }, locale, t] = await Promise.all([einvDetail(viewer, (await params).number), searchParams, getLocale(), getTranslations('einv')]);
  if (!invoice) notFound();
  const reason = reasonText(invoice, t);
  const handOver = mayHandOver(invoice.kind, invoice.state);
  const stopped = invoice.state === 'refused' || (invoice.state === 'held' && invoice.code === 'BUYER');
  const { buyer } = invoice;
  return (
    <>
      <BackLink href="/e-invoicing?tab=list" label={t('detail.back')} />
      <PageHeader title={invoice.number} subtitle={`${kindText(invoice, t)} · ${formatMoney(invoice.total, locale)}`} />
      {done === 'sent' && invoice.state !== 'held' && invoice.state !== 'refused' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('fix.sent')}</span>
        </Note>
      ) : null}
      {invoice.kind === 'standard' && !handOver ? <Note tone="late">{t('detail.noHandOver')}</Note> : null}

      <Card title={t('detail.state')} actions={<StateChip state={invoice.state} t={t} />}>
        {reason ? (
          <p className="m-0">
            <b>{reason.title}</b>
            {reason.body ? <span className="block text-muted">{reason.body}</span> : null}
          </p>
        ) : null}
        {invoice.state === 'held' && invoice.code === 'CERTIFICATE' ? (
          <ButtonLink href="/e-invoicing?tab=showrooms" className="self-start">
            {t('units.renew')}
          </ButtonLink>
        ) : null}
        {invoice.messages.some((m) => m.message) ? (
          <div className="flex flex-col gap-1">
            <b>{t('detail.says')}</b>
            <ul className="m-0 flex list-disc flex-col gap-1 ps-5">
              {invoice.messages.map((m, i) => (
                <li key={i} dir="auto" className="[overflow-wrap:anywhere]">
                  <bdi dir="ltr">{m.code}</bdi> {m.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <DefinitionList
          items={[
            { key: 'customer', term: t('list.customer'), value: <CustomerName name={invoice.customerName} walkIn={invoice.walkIn} /> },
            {
              key: 'order',
              term: t('detail.order'),
              value: (
                <Link href={`/orders/${invoice.orderNumber}`} className="text-info underline underline-offset-[3px]">
                  <bdi dir="ltr">{orderNumber(invoice.orderNumber)}</bdi>
                </Link>
              ),
            },
            { key: 'showroom', term: t('detail.showroom'), value: localName(locale, invoice.branch.nameAr, invoice.branch.nameEn) },
            { key: 'issued', term: t('list.issued'), value: formatDateTime(invoice.issuedAt, locale) },
            ...(invoice.sentAt ? [{ key: 'sent', term: t('detail.sent'), value: formatDateTime(invoice.sentAt, locale) }] : []),
            ...(invoice.acceptedAt ? [{ key: 'accepted', term: t('detail.accepted'), value: formatDateTime(invoice.acceptedAt, locale) }] : []),
            ...(invoice.state === 'waiting' && invoice.tries ? [{ key: 'tries', term: t('detail.tries'), value: invoice.tries }] : []),
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {/* Plain links: the files are made when they are opened. */}
          <a href={`/invoices/${invoice.number}`} target="_blank" rel="noopener" className={buttonClass('secondary')}>
            {t('detail.pdf')}
          </a>
          {handOver && invoice.documents.length ? (
            <a href={`/e-invoicing/${invoice.number}/xml`} className={buttonClass('secondary')}>
              {t('detail.xml')}
            </a>
          ) : null}
        </div>
      </Card>

      {stopped && canManageShop(viewer.role) ? (
        <Card title={t('fix.title')}>
          <ActionForm action={fixAction.bind(null, invoice.number)} className="flex flex-col gap-4">
            {buyer?.customerId ? (
              <>
                <p className="m-0">
                  <b>{t('fix.company', { name: isolate(buyer.name) })}</b>
                  <span className="block text-muted">{t('fix.saved')}</span>
                  <span className="block text-muted">{t('fix.dated')}</span>
                </p>
                <div className="grid gap-4 wide:grid-cols-2">
                  <TextField name="vatNumber" label={t('fix.vatNumber')} inputMode="numeric" dir="ltr" maxLength={19} defaultValue={buyer.vatNumber} hint={t('fix.either')} />
                  <TextField name="crNumber" label={t('fix.crNumber')} inputMode="numeric" dir="ltr" maxLength={14} defaultValue={buyer.crNumber} />
                </div>
                <AddressFields address={buyer.address} written={buyer.addressText} />
              </>
            ) : (
              <p className="m-0">{t('fix.againBody')}</p>
            )}
            <FormMessage />
            <SubmitButton className="self-start">{t(invoice.state === 'refused' ? 'fix.again' : 'fix.send')}</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}

      {invoice.documents.length ? (
        <Card title={t('detail.record')}>
          <p className="m-0 text-muted">{t('detail.recordLead')}</p>
          {invoice.documents.map((d) => (
            <DefinitionList
              key={d.id}
              items={[
                { key: 'counter', term: t('detail.counter'), value: d.counter },
                { key: 'stamped', term: t('detail.stamped'), value: formatDateTime(d.stampedAt, locale) },
                ...(d.issuedAt ? [{ key: 'dated', term: t('detail.dated'), value: formatDateTime(d.issuedAt, locale) }] : []),
                {
                  key: 'answer',
                  term: t('detail.answer'),
                  value: d.answers.length ? d.answers.map((a) => `${t(a.accepted ? 'detail.yes' : 'detail.no')} · ${formatDateTime(a.at, locale)}`).join(' / ') : t('detail.noAnswer'),
                },
                ...([
                  ['uuid', d.uuid],
                  ['hash', d.hash],
                  ['previous', d.previousHash],
                ] as const).map(([key, value]) => ({ key, term: t(`detail.${key}`), value: <bdi dir="ltr" className="text-xs [overflow-wrap:anywhere]">{value}</bdi> })),
              ]}
            />
          ))}
        </Card>
      ) : null}
    </>
  );
}
