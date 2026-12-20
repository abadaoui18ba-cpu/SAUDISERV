import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { approveAtCounterAction } from '@/app/(shop)/studio/actions';
import { editorPerson } from '@/components/studio/DesignPage';
import { DesignStep } from '@/components/take/DesignStep';
import { TakeFrame } from '@/components/take/TakeFrame';
import { Note } from '@/components/ui/Note';
import { defaultSpec } from '@/domain/catalog';
import { designNumber } from '@/domain/design';
import { getDesign, newDesignContext, openDesignId, type DesignView } from '@/server/designs';
import { screenMessages } from '@/server/i18n';
import { requireTaker } from '@/server/viewer';

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');

/**
 * Step 3 of an order on the phone: the person's open design, continued, else a new one. A
 * design is open until it is approved (the prototype's phone app). The open design is named in
 * the address, so the page still shows it once the customer has approved it on the screen; step
 * 4 links back to the one it orders.
 */
export default async function TakeDesignPage({
  params,
  searchParams,
}: {
  params: Promise<{ customer: string; profile: string }>;
  searchParams: Promise<{ design?: Param; measured?: Param }>;
}) {
  const viewer = await requireTaker();
  const [{ customer: customerId, profile: profileId }, search] = await Promise.all([params, searchParams]);
  const forPerson = (d: DesignView | null) => (d && d.person.customerId === customerId && d.person.profileId === profileId ? d : null);

  const base = `/take/${customerId}/${profileId}`;
  const design = forPerson(await getDesign(viewer, one(search.design)));
  if (!design) {
    const open = await openDesignId(viewer, customerId, profileId);
    if (open && open !== one(search.design)) redirect(`${base}/design?design=${open}${one(search.measured) ? '&measured=1' : ''}`);
  }
  const context = design ? null : await newDesignContext(viewer, customerId, profileId);
  const person = design?.person ?? context?.person;
  const catalog = design?.catalog ?? context?.catalog;
  if (!person || !catalog || person.profileId !== profileId) notFound();

  const t = await getTranslations('studio');
  const tp = await getTranslations('phoneOrder');

  return (
    <TakeFrame step="design" back={design ? `${base}/measure?design=${design.id}` : `${base}/measure`}>
      <DesignStep
        key={design?.id ?? 'new'}
        design={
          design
            ? {
                id: design.id,
                number: designNumber(design.number),
                status: design.status,
                version: design.version,
                revision: design.revision,
                spec: design.spec,
                signatureUrl: design.approval?.hasSignature ? `/studio/${design.id}/approval/${design.approval.version}/signature` : null,
              }
            : null
        }
        initialSpec={design?.spec ?? defaultSpec(catalog)}
        person={editorPerson(person)}
        catalog={catalog}
        approvedPrice={design?.approval ? design.price : null}
        approve={approveAtCounterAction.bind(null, design ? { id: design.id } : { customerId, profileId })}
        shop={{ nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn }}
        screenMessages={screenMessages()}
        orderHref={`${base}/order`}
        notes={
          <>
            {one(search.measured) ? (
              <div role="status">
                <Note tone="good" icon="check">
                  {tp('measure.saved')}
                </Note>
              </div>
            ) : null}
            {design?.changeNote ? (
              <Note tone="bad" icon="alert">
                <b>{t('lock.note')}:</b>{' '}
                <span dir="auto" className="whitespace-pre-line">
                  {design.changeNote}
                </span>
              </Note>
            ) : null}
          </>
        }
      />
    </TakeFrame>
  );
}
