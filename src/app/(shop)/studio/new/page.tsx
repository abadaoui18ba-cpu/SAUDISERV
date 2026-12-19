import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CounterApproveButton } from '@/components/studio/DesignForms';
import { CustomerDesigns, editorPerson } from '@/components/studio/DesignPage';
import { StudioEditor } from '@/components/studio/StudioEditor';
import { MeasureStrip, StudioPassport } from '@/components/studio/StudioPassport';
import { BackLink } from '@/components/ui/BackLink';
import { SegLinks } from '@/components/ui/SegLinks';
import { defaultSpec } from '@/domain/catalog';
import { can, canManageShop } from '@/domain/roles';
import { newDesignContext } from '@/server/designs';
import { screenMessages } from '@/server/i18n';
import { measurementUnit } from '@/server/preferences';
import { requireSection } from '@/server/viewer';
import { approveAtCounterAction, createDesignAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('studio'))('newDesign') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');

/** A new design for one of the customer's people. Nothing is kept until it is saved. */
export default async function NewDesignPage({ searchParams }: { searchParams: Promise<{ customer?: Param; profile?: Param }> }) {
  const viewer = await requireSection('studio');
  const search = await searchParams;
  const [context, unit, t] = await Promise.all([
    newDesignContext(viewer, one(search.customer), one(search.profile) || null),
    measurementUnit(),
    getTranslations('studio'),
  ]);
  if (!context) notFound();
  const { person, catalog } = context;

  return (
    <>
      <BackLink href="/studio" label={t('back')} />
      {context.profiles.length > 1 ? (
        <SegLinks
          label={t('people')}
          items={context.profiles.map((p) => ({
            key: p.id,
            href: `/studio/new?customer=${person.customerId}&profile=${p.id}`,
            current: p.id === person.profileId,
            label: (
              <span dir="auto" className="truncate">
                {p.name}
              </span>
            ),
          }))}
        />
      ) : null}
      <CustomerDesigns designs={context.designs} currentId={null} />
      <StudioEditor
        key={`new:${person.customerId}:${person.profileId}`}
        design={null}
        initialSpec={defaultSpec(catalog)}
        person={editorPerson(person)}
        catalog={catalog}
        approvedPrice={null}
        unit={unit}
        save={createDesignAction.bind(null, person.customerId, person.profileId)}
        canSetPrices={canManageShop(viewer.role) && can(viewer.role, 'editPrices')}
        passport={<StudioPassport person={person} unit={unit} />}
        sheetMeasurements={person.measurements ? <MeasureStrip values={person.measurements.values} unit="cm" /> : null}
        actions={<CounterApproveButton />}
        approve={approveAtCounterAction.bind(null, { customerId: person.customerId, profileId: person.profileId })}
        signatureUrl={null}
        shop={{ nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn }}
        screenMessages={screenMessages()}
      />
    </>
  );
}
