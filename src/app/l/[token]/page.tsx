import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { ApprovalLink } from '@/components/link/ApprovalLink';
import { LinkFrame } from '@/components/link/LinkFrame';
import { APPROVAL_LINK_DAYS } from '@/domain/design';
import { isRobot } from '@/domain/tracking';
import { isolate } from '@/i18n/text';
import { openLink } from '@/server/links';
import { userAgent } from '@/server/request';
import { approveLinkAction, requestChangeAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customerLink');
  // The words of the link's preview where it is shared: the shop's customer reads them, so nothing about Khayt.
  return { title: t('title'), description: t('metaDescription'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/**
 * The customer's approval link (brief rule 4 and rule 11): no sign-in, the token is the key.
 * It shows the design to approve, the approved version, or why the link no longer works,
 * and never anything internal.
 */
export default async function ApprovalLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await openLink(token, !isRobot(await userAgent()));
  if (!page) notFound();
  const t = await getTranslations('customerLink.approval');
  const { design } = page;

  let body;
  if (design && (page.state === 'open' || page.state === 'approved')) {
    const messages = await getMessages();
    body = (
      <NextIntlClientProvider
        messages={{
          customerLink: messages.customerLink,
          catalog: messages.catalog,
          studio: { spec: messages.studio.spec, stage: messages.studio.stage, screen: messages.studio.screen },
        }}
      >
        <ApprovalLink
          open={page.state === 'open'}
          design={design}
          vat={page.shop.vat}
          approvedAt={page.approvedAt}
          expiresAt={page.expiresAt}
          changeRequest={page.changeRequest}
          changeRequestsLeft={page.changeRequestsLeft}
          approve={approveLinkAction.bind(null, token)}
          requestChange={requestChangeAction.bind(null, token)}
        />
      </NextIntlClientProvider>
    );
  } else {
    const [title, text] =
      page.state === 'stopped'
        ? [t('stoppedTitle'), t('stoppedBody')]
        : page.state === 'expired'
          ? [t('expiredTitle'), t('expiredBody', { days: APPROVAL_LINK_DAYS })]
          : [t('outdatedTitle'), t('outdatedBody')];
    body = (
      <section className="flex max-w-xl flex-col gap-3 py-4">
        <h1 className="k-title m-0 font-display text-[28px] leading-[1.2] font-semibold">{title}</h1>
        <p className="m-0 text-base text-muted">{text}</p>
      </section>
    );
  }

  return (
    <LinkFrame
      shop={page.shop}
      logoSrc={page.shop.hasLogo ? `/l/${token}/logo` : null}
      subtitle={design ? `${t('for', { name: isolate(design.personName) })} · ${isolate(design.number)}` : null}
      phone={page.phone}
    >
      {body}
    </LinkFrame>
  );
}
