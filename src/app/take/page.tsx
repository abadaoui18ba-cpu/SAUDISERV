import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { NumberStep } from '@/components/take/NumberStep';
import { TakeFoot } from '@/components/take/TakeFoot';
import { TakeFrame } from '@/components/take/TakeFrame';
import { Avatar } from '@/components/ui/Avatar';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { formatDate } from '@/i18n/format';
import { getCustomer, type CustomerView } from '@/server/customers';
import { requireTaker } from '@/server/viewer';
import { addCustomerAction, lookUpNumberAction } from './actions';

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');

/** Step 1 of an order on the phone: the customer, by their mobile number (brief rule 1). */
export default async function TakeCustomerPage({ searchParams }: { searchParams: Promise<{ customer?: Param; profile?: Param }> }) {
  const viewer = await requireTaker();
  const search = await searchParams;
  const id = one(search.customer);
  const customer = id ? await getCustomer(viewer, id) : null;
  if (id && !customer) redirect('/take');

  return (
    <TakeFrame step="customer" back="/">
      <NumberStep
        found={customer ? { id: customer.id, mobile: customer.mobile } : null}
        lookUp={lookUpNumberAction}
        add={addCustomerAction}
      >
        {customer ? <Found customer={customer} profileId={one(search.profile)} /> : null}
      </NumberStep>
    </TakeFrame>
  );
}

const STATE_TONE = { valid: 'good', stale: 'late', estimated: 'bad', none: 'bad' } as const;

/** The customer who has the number: who the order is for, and where their measurements stand. */
async function Found({ customer, profileId }: { customer: CustomerView; profileId: string }) {
  const [t, tc, locale] = await Promise.all([getTranslations('phoneOrder.customer'), getTranslations('customers'), getLocale()]);
  const profile = customer.profiles.find((p) => p.id === profileId) ?? customer.profiles[0] ?? null;
  return (
    <>
      <section aria-labelledby="take-customer" className="flex flex-col gap-2.5 rounded-card border border-good bg-surface p-3.5">
        <div className="flex items-center gap-2.5">
          <Avatar name={customer.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="take-customer" className="m-0 truncate text-[15px] font-bold">
              <bdi>{customer.name}</bdi>
            </h2>
            <p className="m-0 text-[12.5px] text-muted">{t('since', { date: formatDate(customer.createdAt, locale) })}</p>
          </div>
          <Chip tone="good">{t('found')}</Chip>
        </div>
        {profile ? (
          <>
            <p id="take-person" className="m-0 text-[12.5px] text-muted">
              {t('forWhom')}
            </p>
            <ul aria-labelledby="take-person" className="m-0 flex list-none flex-wrap gap-2 p-0">
              {customer.profiles.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/take?customer=${customer.id}&profile=${p.id}`}
                    replace
                    scroll={false}
                    aria-current={p.id === profile.id ? 'true' : undefined}
                    className="group inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-semibold text-ink no-underline hover:border-ink aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-bg"
                  >
                    <bdi>{p.name}</bdi>
                    <i className="font-medium text-muted not-italic group-aria-[current=true]:text-inherit">{tc(`relations.${p.relation}`)}</i>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="m-0 flex items-center gap-2 text-[13px]">
              <Chip tone={STATE_TONE[profile.freshness.state]}>{tc(`passport.${profile.freshness.state === 'valid' ? 'valid' : profile.freshness.state === 'stale' ? 'stale' : 'notMeasured'}`)}</Chip>
              <span className="text-muted">{t(`state.${profile.freshness.state}`)}</span>
            </p>
          </>
        ) : (
          <Note tone="late">
            <span>{t('noPeople')}</span>{' '}
            <Link href={`/customers/${customer.id}`} className="text-inherit underline underline-offset-4">
              {t('openPage')}
            </Link>
          </Note>
        )}
        {customer.notes ? (
          <Note tone="late" icon="alert">
            <span dir="auto" className="whitespace-pre-line">
              {customer.notes}
            </span>
          </Note>
        ) : null}
      </section>
      {profile ? (
        <TakeFoot>
          <Link href={`/take/${customer.id}/${profile.id}/measure`} className="k-next">
            {t('continue')}
          </Link>
        </TakeFoot>
      ) : null}
    </>
  );
}
