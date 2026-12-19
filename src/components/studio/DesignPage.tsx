import { getTranslations } from 'next-intl/server';
import type { DesignListItem, DesignPerson } from '@/server/designs';
import { DesignCard } from './DesignCard';
import type { EditorPerson } from './StudioEditor';

/** What the studio's editor needs to know of the person. */
export function editorPerson(person: DesignPerson): EditorPerson {
  return {
    name: person.profileName,
    customerName: person.customerName,
    child: person.child,
    measurements: person.measurements?.values ?? null,
  };
}

/** The customer's designs in a row above the studio (the prototype's `.dzrow`). */
export async function CustomerDesigns({ designs, currentId }: { designs: DesignListItem[]; currentId: string | null }) {
  if (!designs.length) return null;
  const t = await getTranslations('studio');
  return (
    <section aria-label={t('customerDesigns')} className="min-w-0">
      <ul className="m-0 flex list-none gap-2.5 overflow-x-auto p-0.5 pb-1.5">
        {designs.map((d) => (
          <li key={d.id} className="w-[230px] flex-none">
            <DesignCard design={d} current={d.id === currentId} showCustomer={false} />
          </li>
        ))}
      </ul>
    </section>
  );
}
