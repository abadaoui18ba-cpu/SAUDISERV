import 'server-only';
import QRCode from 'qrcode';

/**
 * A QR code as an SVG picture in a data: address, for pages and printed documents alike (a
 * document fetches nothing). Medium error correction, as receipt printers and phone cameras
 * read it reliably at 30 mm.
 */
export async function qrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#000000', light: '#ffffff' } });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
