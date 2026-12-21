import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { EMAIL_CODE } from '@/domain/email';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.confirmed'))('title'), robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<{ link?: string | string[] }> };

/**
 * Where a confirmation email's button lands on a browser that isn't signed in to that account
 * (decision 301): the address is confirmed, and the page that asked for it moves on by itself; or
 * the link no longer works, and how to get a new one. It confirms nothing itself.
 */
export default async function ConfirmedPage({ searchParams }: Props) {
  const closed = (await searchParams).link === 'closed';
  const t = await getTranslations('auth.confirmed');
  return (
    <Panel
      title={closed ? t('closedTitle') : t('title')}
      lead={closed ? t('closedLead', { minutes: EMAIL_CODE.ttlMinutes }) : t('lead')}
    >
      <ButtonLink href="/sign-in" variant={closed ? 'primary' : 'secondary'} className="self-start">
        {t('signIn')}
      </ButtonLink>
    </Panel>
  );
}
