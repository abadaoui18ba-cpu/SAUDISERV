/**
 * An invoice as ZATCA's integration phase takes it: a UBL 2.1 document in the KSA profile
 * (Electronic Invoice XML Implementation Standard).
 *
 * It is written already in canonical form (C14N 1.1): no space between elements, attributes and
 * namespaces in order, no self-closing elements, and only the escapes that form keeps. ZATCA takes
 * three parts out before it makes the fingerprint (the signature's extension, the signature's
 * reference and the QR code), so the text without them is byte for byte what ZATCA hashes.
 */
import type { NationalAddress } from '../../address';
import { sar, type InvoiceKind, type InvoiceLine, type InvoiceType } from '../../invoice';
import { VAT_PERCENT } from '../../order';

/** 388 tax invoice, 381 credit note, 383 debit note (only among the samples a new unit sends). */
export type DocumentCode = '388' | '381' | '383';

export const documentCode = (type: InvoiceType): DocumentCode => (type === 'credit_note' ? '381' : '388');

export interface XmlSeller {
  /** As on the VAT certificate */
  name: string;
  vatNumber: string;
  /** 10 digits */
  crNumber: string;
  address: NationalAddress;
}

/** A company: its VAT number, or its commercial registration number when it isn't registered for VAT. */
export interface XmlBuyer {
  name: string;
  vatNumber: string | null;
  crNumber: string | null;
  address: NationalAddress;
}

export interface XmlDocument {
  number: string;
  uuid: string;
  /** Riyadh: 2027-01-20 and 14:05:09 */
  date: string;
  time: string;
  /** The day of the supply; for a note, that of the invoice it is about */
  supplied: string;
  code: DocumentCode;
  kind: InvoiceKind;
  /** The unit's counter: 1 for its first document, never set back */
  counter: number;
  /** The fingerprint of the unit's document before this one */
  previousHash: string;
  seller: XmlSeller;
  /** A company's invoice only: a simplified one doesn't tell ZATCA who the person is */
  buyer: XmlBuyer | null;
  /** A note: the invoice it is about, and why */
  original: { number: string; reason: string } | null;
  lines: readonly Pick<InvoiceLine, 'nameAr' | 'quantity' | 'net'>[];
  /** Halalas */
  net: number;
  vat: number;
  total: number;
}

/** The first document's "fingerprint before", from the Security Features Implementation Standards: the hash of "0". */
export const FIRST_PREVIOUS_HASH = 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

/** Characters XML has no way to write, and each lone half of a pair. */
 
const IMPOSSIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Text as canonical XML writes it, on one line. */
export function xmlText(value: string): string {
  return value.replace(IMPOSSIBLE, '').replace(/\s+/g, ' ').trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const el = (name: string, content: string, attributes = '') => `<${name}${attributes}>${content}</${name}>`;
const cbc = (name: string, value: string, attributes = '') => el(`cbc:${name}`, value, attributes);
const cac = (name: string, ...content: string[]) => el(`cac:${name}`, content.join(''));
const amount = (name: string, halalas: number) => cbc(name, sar(halalas), ' currencyID="SAR"');
const VAT_SCHEME = cac('TaxScheme', cbc('ID', 'VAT'));
const PERCENT = `${VAT_PERCENT}.00`;

/** What a registration number is to ZATCA: the unified number, which starts with 7, has a label of its own (BR-KSA-08, 14). */
const numberScheme = (n: string) => (n.startsWith('7') ? '700' : 'CRN');

function party(p: { name: string; vatNumber: string | null; crNumber: string | null; address: NationalAddress }): string {
  const a = p.address;
  return cac(
    'Party',
    p.crNumber ? cac('PartyIdentification', cbc('ID', xmlText(p.crNumber), ` schemeID="${numberScheme(p.crNumber)}"`)) : '',
    cac(
      'PostalAddress',
      cbc('StreetName', xmlText(a.street)),
      cbc('BuildingNumber', xmlText(a.building)),
      cbc('CitySubdivisionName', xmlText(a.district)),
      cbc('CityName', xmlText(a.city)),
      cbc('PostalZone', xmlText(a.postalCode)),
      cac('Country', cbc('IdentificationCode', 'SA')),
    ),
    p.vatNumber ? cac('PartyTaxScheme', cbc('CompanyID', xmlText(p.vatNumber)), VAT_SCHEME) : '',
    cac('PartyLegalEntity', cbc('RegistrationName', xmlText(p.name))),
  );
}

/** A line's VAT as ZATCA counts it: its own amount × 15%, to the halala. */
export const lineVat = (net: number) => Math.round((net * VAT_PERCENT) / 100);

function line(l: XmlDocument['lines'][number], i: number): string {
  const vat = lineVat(l.net);
  const each = l.net / l.quantity;
  // The price of one piece, when it comes to whole halalas; otherwise the price of them all, so that
  // price × quantity is exactly the line's amount.
  const price = Number.isInteger(each) ? amount('PriceAmount', each) : amount('PriceAmount', l.net) + cbc('BaseQuantity', String(l.quantity), ' unitCode="PCE"');
  return cac(
    'InvoiceLine',
    cbc('ID', String(i + 1)),
    cbc('InvoicedQuantity', String(l.quantity), ' unitCode="PCE"'),
    amount('LineExtensionAmount', l.net),
    cac('TaxTotal', amount('TaxAmount', vat), amount('RoundingAmount', l.net + vat)),
    cac('Item', cbc('Name', xmlText(l.nameAr)), cac('ClassifiedTaxCategory', cbc('ID', 'S'), cbc('Percent', PERCENT), VAT_SCHEME)),
    cac('Price', price),
  );
}

const ROOT =
  '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">';
const SIGNATURE = cac('Signature', cbc('ID', 'urn:oasis:names:specification:ubl:signature:Invoice'), cbc('SignatureMethod', 'urn:oasis:names:specification:ubl:dsig:enveloped:xades'));
const attached = (value: string) => cac('Attachment', cbc('EmbeddedDocumentBinaryObject', value, ' mimeCode="text/plain"'));

/** The document around the three parts that aren't in its fingerprint. */
export interface XmlParts {
  /** The opening tag: the signature's extension comes right after it */
  root: string;
  /** Up to the QR code and the signature's reference */
  before: string;
  after: string;
}

export function invoiceXml(d: XmlDocument): XmlParts {
  const before = [
    cbc('ProfileID', 'reporting:1.0'),
    cbc('ID', xmlText(d.number)),
    cbc('UUID', d.uuid),
    cbc('IssueDate', d.date),
    cbc('IssueTime', d.time),
    cbc('InvoiceTypeCode', d.code, ` name="${d.kind === 'standard' ? '0100000' : '0200000'}"`),
    cbc('DocumentCurrencyCode', 'SAR'),
    cbc('TaxCurrencyCode', 'SAR'),
    d.original ? cac('BillingReference', cac('InvoiceDocumentReference', cbc('ID', xmlText(d.original.number)))) : '',
    cac('AdditionalDocumentReference', cbc('ID', 'ICV'), cbc('UUID', String(d.counter))),
    cac('AdditionalDocumentReference', cbc('ID', 'PIH'), attached(d.previousHash)),
  ].join('');
  const after = [
    cac('AccountingSupplierParty', party(d.seller)),
    cac('AccountingCustomerParty', d.buyer ? party(d.buyer) : ''),
    // A tax invoice says when it was supplied (BR-KSA-15).
    d.kind === 'standard' ? cac('Delivery', cbc('ActualDeliveryDate', d.supplied)) : '',
    // Only a note needs this part: its reason is written there (BR-KSA-17). 1: no way of paying is named.
    d.original ? cac('PaymentMeans', cbc('PaymentMeansCode', '1'), cbc('InstructionNote', xmlText(d.original.reason))) : '',
    // The VAT twice, as the standard asks: in the accounting currency, then with its breakdown.
    cac('TaxTotal', amount('TaxAmount', d.vat)),
    cac(
      'TaxTotal',
      amount('TaxAmount', d.vat),
      cac('TaxSubtotal', amount('TaxableAmount', d.net), amount('TaxAmount', d.vat), cac('TaxCategory', cbc('ID', 'S'), cbc('Percent', PERCENT), VAT_SCHEME)),
    ),
    cac(
      'LegalMonetaryTotal',
      amount('LineExtensionAmount', d.net),
      amount('TaxExclusiveAmount', d.net),
      amount('TaxInclusiveAmount', d.total),
      amount('PayableAmount', d.total),
    ),
    d.lines.map(line).join(''),
    '</Invoice>',
  ].join('');
  return { root: ROOT, before, after };
}

/** What the fingerprint is made of. */
export const hashedText = (p: XmlParts) => p.root + p.before + p.after;

/** The whole document, with its stamp and its QR code. */
export function stampedXml(p: XmlParts, extensions: string, qr: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${p.root}${extensions}${p.before}${cac('AdditionalDocumentReference', cbc('ID', 'QR'), attached(qr))}${SIGNATURE}${p.after}`;
}

/** The QR code inside a document, such as the one ZATCA sends back once it cleared it; null when there is none. */
export function qrInXml(xml: string): string | null {
  return /<cbc:ID>\s*QR\s*<\/cbc:ID>[\s\S]*?<cbc:EmbeddedDocumentBinaryObject[^>]*>\s*([A-Za-z0-9+/=]+)\s*<\/cbc:EmbeddedDocumentBinaryObject>/.exec(xml)?.[1] ?? null;
}
