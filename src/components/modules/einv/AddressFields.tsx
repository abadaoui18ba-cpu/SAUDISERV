import { getTranslations } from 'next-intl/server';
import { TextField } from '@/components/forms/fields';
import { ADDRESS_PARTS, type AddressPart, type NationalAddress } from '@/domain/address';

const DIGITS: Partial<Record<AddressPart, number>> = { building: 4, postalCode: 5 };

/** A national address in its parts, as ZATCA wants it. `written`: the line there is now, to copy from. */
export async function AddressFields({ address, written }: { address: NationalAddress | null; written: string | null }) {
  const t = await getTranslations('einv.address');
  return (
    <fieldset className="m-0 flex flex-col gap-3 border-0 p-0 wide:col-span-2">
      <legend className="mb-1 p-0 font-bold">{t('title')}</legend>
      {!address && written ? <p className="m-0 text-muted">{t('now', { address: written })}</p> : null}
      <div className="grid gap-4 wide:grid-cols-2">
        {ADDRESS_PARTS.map((part) => {
          const digits = DIGITS[part];
          return (
            <TextField
              key={part}
              name={part}
              label={t(part)}
              defaultValue={address?.[part]}
              maxLength={digits ?? 100}
              {...(digits ? { inputMode: 'numeric' as const, dir: 'ltr' as const } : {})}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
