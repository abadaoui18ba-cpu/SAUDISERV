/**
 * A Saudi national address (العنوان الوطني), in the parts that e-invoicing asks for: ZATCA's XML
 * Implementation Standard refuses an address without them (BR-KSA-09, 37, 63, 66). The branch's
 * and the company's `address` stays the one line people read; this says the same in parts.
 */
import { toLatinDigits } from './phone';

export interface NationalAddress {
  /** 4 digits */
  building: string;
  street: string;
  district: string;
  city: string;
  /** 5 digits */
  postalCode: string;
}

export const ADDRESS_PARTS = ['building', 'street', 'district', 'city', 'postalCode'] as const satisfies readonly (keyof NationalAddress)[];
export type AddressPart = (typeof ADDRESS_PARTS)[number];

/** A part longer than this isn't a name of a street, a district or a city. */
export const ADDRESS_PART_MAX = 100;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The address as typed (digits in either script), and the parts that are missing or wrong. */
export function readNationalAddress(typed: Record<AddressPart, string>): { address: NationalAddress; wrong: AddressPart[] } {
  const address: NationalAddress = {
    building: toLatinDigits(clean(typed.building)),
    street: clean(typed.street),
    district: clean(typed.district),
    city: clean(typed.city),
    postalCode: toLatinDigits(clean(typed.postalCode)),
  };
  const wrong = ADDRESS_PARTS.filter((part) => {
    if (part === 'building') return !/^\d{4}$/.test(address.building);
    if (part === 'postalCode') return !/^\d{5}$/.test(address.postalCode);
    return !address[part] || address[part].length > ADDRESS_PART_MAX;
  });
  return { address, wrong };
}

/** A kept address read back: null when there is none, or it isn't whole. */
export function nationalAddressOf(value: unknown): NationalAddress | null {
  if (typeof value !== 'object' || value === null) return null;
  const parts = value as Record<string, unknown>;
  if (ADDRESS_PARTS.some((p) => typeof parts[p] !== 'string')) return null;
  const { address, wrong } = readNationalAddress(parts as Record<AddressPart, string>);
  return wrong.length ? null : address;
}

/** The line people read: "7421 طريق العليا، العليا، الرياض 12213". */
export function addressLine(a: NationalAddress): string {
  return `${a.building} ${a.street}، ${a.district}، ${a.city} ${a.postalCode}`;
}
