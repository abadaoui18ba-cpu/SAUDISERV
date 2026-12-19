import { redirect } from 'next/navigation';
import { requireSection } from '@/server/viewer';

export default async function SettingsPage() {
  await requireSection('settings');
  redirect('/settings/catalog');
}
