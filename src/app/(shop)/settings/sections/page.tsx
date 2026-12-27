import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { MODULE_HOME } from '@/domain/modules';
import { shopModules } from '@/server/modules/gate';
import { requireSection } from '@/server/viewer';
import { switchModuleAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('sections') };
}

/** Khayt's sections that this shop can switch on; the page is there once one is built. */
export default async function SectionsPage() {
  const viewer = await requireSection('settings');
  const [modules, t] = await Promise.all([shopModules(viewer), getTranslations()]);
  if (!modules.length) notFound();
  return (
    <Card title={t('sections.title')} titleId="sections-title">
      <p className="m-0 text-muted">{t('sections.lead')}</p>
      <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="sections-title">
        {modules.map(({ module: name, state }) => (
          <li key={name} className="flex flex-wrap items-start gap-3 border-t border-line py-3 last:pb-0">
            <span className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <b>{t(`activity.modules.${name}`)}</b>
                <Chip tone={state.running ? 'good' : 'idle'}>{t(state.running ? 'sections.on' : state.inPlan ? 'sections.off' : 'sections.notInPlan')}</Chip>
              </span>
              <span className="text-muted">{t(`sections.about.${name}`)}</span>
            </span>
            {state.running && MODULE_HOME[name] ? <ButtonLink href={MODULE_HOME[name].href}>{t('sections.open')}</ButtonLink> : null}
            {!state.inPlan ? (
              <ButtonLink href="/subscribe" variant="secondary">
                {t('subscription.setup.change')}
              </ButtonLink>
            ) : null}
            {state.on || state.inPlan ? (
              <ActionForm action={switchModuleAction.bind(null, name, !state.on)} className="flex flex-col gap-2">
                <SubmitButton variant={state.on ? 'secondary' : 'primary'} label={`${t(state.on ? 'sections.turnOff' : 'sections.turnOn')}: ${t(`activity.modules.${name}`)}`}>
                  {t(state.on ? 'sections.turnOff' : 'sections.turnOn')}
                </SubmitButton>
                <FormMessage />
              </ActionForm>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
