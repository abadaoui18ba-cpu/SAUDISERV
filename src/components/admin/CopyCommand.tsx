import { getTranslations } from 'next-intl/server';
import { CopyText } from '@/components/subscription/CopyText';

/** A command for the server's terminal, or an address to give elsewhere: to read, and to copy. */
export async function CopyCommand({ id, value }: { id: string; value: string }) {
  const how = await getTranslations('subscription.how');
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <code id={id} dir="ltr" className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[13px] [overflow-wrap:anywhere]">
        {value}
      </code>
      <CopyText value={value} label={how('copy')} copied={how('copied')} describedBy={id} />
    </div>
  );
}
