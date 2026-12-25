/**
 * The parts of a document's stamp that are text (Electronic Invoice Security Features
 * Implementation Standards): the XAdES extension and the QR code's nine tags. The keys, hashes and
 * signatures themselves are made in src/server/modules/einv/crypto.ts.
 */
import { xmlText } from './xml';

/** What the stamp says about the unit's certificate. */
export interface StampCertificate {
  /** The certificate in base64, on one line */
  base64: string;
  /** SHA-256 of that text, in hex, in base64 */
  digest: string;
  issuer: string;
  serialNumber: string;
}

const DS = ' xmlns:ds="http://www.w3.org/2000/09/xmldsig#"';
const SHA256 = 'http://www.w3.org/2001/04/xmlenc#sha256';
const C14N = 'http://www.w3.org/2006/12/xml-c14n11';

/**
 * The signed properties. ZATCA hashes them as they stand, spaces and lines included, with the
 * namespaces written on each element (`alone`): the layout below is the one it expects.
 */
export function signedProperties(at: string, c: StampCertificate, alone: boolean): string {
  const ds = alone ? DS : '';
  return `<xades:SignedProperties${alone ? ' xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"' : ''} Id="xadesSignedProperties">
                                    <xades:SignedSignatureProperties>
                                        <xades:SigningTime>${at}</xades:SigningTime>
                                        <xades:SigningCertificate>
                                            <xades:Cert>
                                                <xades:CertDigest>
                                                    <ds:DigestMethod${ds} Algorithm="${SHA256}"/>
                                                    <ds:DigestValue${ds}>${c.digest}</ds:DigestValue>
                                                </xades:CertDigest>
                                                <xades:IssuerSerial>
                                                    <ds:X509IssuerName${ds}>${xmlText(c.issuer)}</ds:X509IssuerName>
                                                    <ds:X509SerialNumber${ds}>${c.serialNumber}</ds:X509SerialNumber>
                                                </xades:IssuerSerial>
                                            </xades:Cert>
                                        </xades:SigningCertificate>
                                    </xades:SignedSignatureProperties>
                                </xades:SignedProperties>`;
}

const without = (path: string) => `<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116"><ds:XPath>not(//ancestor-or-self::${path})</ds:XPath></ds:Transform>`;

export function stampExtension(s: { hash: string; signature: string; propertiesDigest: string; at: string; certificate: StampCertificate }): string {
  return [
    '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI><ext:ExtensionContent>',
    '<sig:UBLDocumentSignatures xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2" xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2">',
    '<sac:SignatureInformation><cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID><sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>',
    `<ds:Signature${DS} Id="signature"><ds:SignedInfo><ds:CanonicalizationMethod Algorithm="${C14N}"/><ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"/>`,
    '<ds:Reference Id="invoiceSignedData" URI=""><ds:Transforms>',
    without('ext:UBLExtensions'),
    without('cac:Signature'),
    without("cac:AdditionalDocumentReference[cbc:ID='QR']"),
    `<ds:Transform Algorithm="${C14N}"/></ds:Transforms><ds:DigestMethod Algorithm="${SHA256}"/><ds:DigestValue>${s.hash}</ds:DigestValue></ds:Reference>`,
    `<ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties"><ds:DigestMethod Algorithm="${SHA256}"/><ds:DigestValue>${s.propertiesDigest}</ds:DigestValue></ds:Reference></ds:SignedInfo>`,
    `<ds:SignatureValue>${s.signature}</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${s.certificate.base64}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>`,
    `<ds:Object><xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">${signedProperties(s.at, s.certificate, false)}</xades:QualifyingProperties></ds:Object>`,
    '</ds:Signature></sac:SignatureInformation></sig:UBLDocumentSignatures></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>',
  ].join('');
}

/**
 * The integration phase's QR code: tags 1 to 5 as before, then the fingerprint and the signature (in
 * base64, as text), the public key, and ZATCA's signature on the certificate (both as bytes).
 * A length over 127 takes more than one byte, as BER writes it.
 */
export function stampedQr(values: readonly (string | Uint8Array)[]): string {
  const encoder = new TextEncoder();
  const bytes: number[] = [];
  values.forEach((value, i) => {
    const v = typeof value === 'string' ? encoder.encode(value) : value;
    if (v.length > 0xffff) throw new Error(`QR tag ${i + 1} is ${v.length} bytes long`);
    const length = v.length < 128 ? [v.length] : v.length < 256 ? [0x81, v.length] : [0x82, v.length >> 8, v.length & 0xff];
    bytes.push(i + 1, ...length, ...v);
  });
  return btoa(bytes.map((b) => String.fromCharCode(b)).join(''));
}
