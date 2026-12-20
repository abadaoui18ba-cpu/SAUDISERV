import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SharedLink } from '@/components/forms/SharedLink';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { accountName } from '@/domain/accounts';
import { PIN_LENGTH, stageOfRole } from '@/domain/production';
import { formatDate } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { listBranches } from '@/server/branches';
import { getTeamMember } from '@/server/team';
import { requireSection } from '@/server/viewer';
import { accessAction, pinAction, savePersonAction } from '../../actions';
import { PersonForm } from '../PersonForm';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const viewer = await requireSection('settings');
  const person = await getTeamMember(viewer, (await params).id);
  return { title: person ? localName(await getLocale(), person.nameAr, person.nameEn) : (await getTranslations('team'))('people') };
}

const PIN_TONE = { none: 'text-muted', set: 'text-good', wait: 'text-late', stopped: 'text-bad' } as const;

/** One person: their details, whether they can sign in to the app, and a workshop worker's PIN for the tablet. */
export default async function PersonPage({ params, searchParams }: Props) {
  const viewer = await requireSection('settings');
  const { id } = await params;
  const [person, branches, t, locale] = await Promise.all([getTeamMember(viewer, id), listBranches(viewer), getTranslations(), getLocale()]);
  if (!person) notFound();
  const added = (await searchParams).added === '1';
  const isSelf = person.id === viewer.staffId;
  const name = localName(locale, person.nameAr, person.nameEn);

  return (
    <>
      <BackLink href="/settings/team" label={t('team.backToTeam')} />
      {added ? (
        <p role="status" className="m-0 rounded-[10px] bg-good-bg px-3 py-2 font-semibold text-good">
          {t('team.form.created')}
        </p>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title={name}>
          <PersonForm action={savePersonAction.bind(null, person.id)} person={person} branches={branches} />
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('team.invite.title')} titleId="access">
            {person.access === 'joined' ? (
              <p className="m-0">{t('team.invite.joined', { account: person.account ? ltr(accountName(person.account)) : '' })}</p>
            ) : person.access === 'invited' && person.inviteEndsAt ? (
              <p className="m-0">{t('team.invite.invited', { date: formatDate(person.inviteEndsAt, locale) })}</p>
            ) : (
              <p className="m-0 text-muted">{t('team.invite.none')}</p>
            )}

            {!person.active ? <p className="m-0 text-[12.5px] text-muted">{t('team.errors.inactive')}</p> : null}

            <ActionForm action={accessAction.bind(null, person.id)} className="flex flex-col items-start gap-2">
              <div className="flex flex-wrap gap-2">
                {person.active && person.access !== 'joined' ? (
                  <SubmitButton name="intent" value="invite" variant={person.access === 'invited' ? 'secondary' : 'primary'}>
                    <Icon name="link" size={16} />
                    {person.access === 'invited' ? t('team.invite.remake') : t('team.invite.make')}
                  </SubmitButton>
                ) : null}
                {person.access !== 'none' && !isSelf ? (
                  <SubmitButton name="intent" value={person.access === 'invited' ? 'cancel' : 'remove'} variant="danger">
                    {person.access === 'invited' ? t('team.invite.cancel') : t('team.invite.remove')}
                  </SubmitButton>
                ) : null}
              </div>
              <FormMessage />
              <SharedLink
                labels={{ link: t('team.invite.link'), copy: t('team.invite.copy'), copied: t('team.invite.copied'), whatsapp: t('team.invite.whatsapp') }}
              />
            </ActionForm>
          </Card>

          {stageOfRole(person.role) ? (
            <Card title={t('team.pin.title')} titleId="pin">
              <p className="m-0">{t('team.pin.lead', { name })}</p>
              <p className={`m-0 font-semibold ${PIN_TONE[person.pin]}`}>{t(`team.pin.state.${person.pin}`)}</p>
              {person.active ? (
                <ActionForm action={pinAction.bind(null, person.id)} className="flex flex-col items-start gap-2">
                  <TextField
                    name="pin"
                    label={t('team.pin.new')}
                    hint={t('team.pin.hint', { name })}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={PIN_LENGTH}
                    dir="ltr"
                    className="w-full max-w-[220px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <SubmitButton name="intent" value="set">
                      {t('team.pin.save')}
                    </SubmitButton>
                    {person.pin !== 'none' ? (
                      <SubmitButton name="intent" value="remove" variant="danger">
                        {t('team.pin.remove')}
                      </SubmitButton>
                    ) : null}
                  </div>
                  <FormMessage />
                </ActionForm>
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
