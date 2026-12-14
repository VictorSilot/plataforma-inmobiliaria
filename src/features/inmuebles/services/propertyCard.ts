import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { formatBRL } from '@/lib/utils';
import logoMariel from '@/assets/logo-mariel.jpg';
import type { Property } from '../types';

/** Cartão de visita comercial do imóvel (Evolução §10): PDF vertical com
 * logo oficial (sem deformar), dados reais do imóvel e QR para a ficha
 * digital pública. Compartilhável por WhatsApp/link. */
export function propertyShareUrl(propertyId: string): string {
  return `${window.location.origin}/portal/${propertyId}`;
}
export function whatsappShareUrl(property: Property): string {
  const price = property.sale_price ?? property.rent_price;
  const text = `${property.title} — ${formatBRL(price)} · ${propertyShareUrl(property.id)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function generatePropertyCardPdf(property: Property, companyName: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 595]); // A5 vertical, redes sociais/visita
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const dark = rgb(0.05, 0.25, 0.18);
  let y = 545;
  try {
    const logoBytes = await (await fetch(logoMariel)).arrayBuffer();
    const logo = await doc.embedJpg(logoBytes);
    const scale = Math.min(180 / logo.width, 64 / logo.height);
    page.drawImage(logo, { x: 36, y: y - logo.height * scale + 20, width: logo.width * scale, height: logo.height * scale });
  } catch { /* logo é decorativo no PDF; dados seguem */ }
  y -= 70;
  const line = (text: string, size = 12, f = font) => {
    page.drawText(text.slice(0, 64), { x: 36, y, size, font: f, color: dark }); y -= size + 8;
  };
  line(companyName || 'Mariel López – Corretora de Imóveis', 11, bold);
  line(property.title, 18, bold);
  line(`Código: ${property.code}`);
  const price = property.sale_price ?? property.rent_price;
  line(property.sale_price ? `Venda: ${formatBRL(price)}` : `Locação: ${formatBRL(price)}/mês`, 16, bold);
  const address = [property.address_street, property.address_number, property.address_neighborhood,
    property.address_city, property.address_state].filter(Boolean).join(', ');
  if (address) line(address, 11);
  line(`Área total: ${property.total_area_m2 ?? '—'} m² · Construída: ${property.built_area_m2 ?? '—'} m²`);
  line(`${property.bedrooms} quarto(s) · ${property.suites} suíte(s) · ${property.bathrooms} banheiro(s) · ${property.garages} vaga(s)`);
  if (property.description) {
    const words = property.description.split(/\s+/); let current = '';
    for (const w of words) {
      if ((current + ' ' + w).length > 58) { line(current, 11); current = w; if (y < 190) break; }
      else current = current ? `${current} ${w}` : w;
    }
    if (current && y >= 190) line(current, 11);
  }
  const qrDataUrl = await QRCode.toDataURL(propertyShareUrl(property.id), { width: 240, margin: 1 });
  const qr = await doc.embedPng(await (await fetch(qrDataUrl)).arrayBuffer());
  page.drawImage(qr, { x: 36, y: 56, width: 110, height: 110 });
  page.drawText('Aponte a câmera para a ficha digital', { x: 160, y: 130, size: 11, font, color: dark });
  page.drawText(propertyShareUrl(property.id).slice(0, 52), { x: 160, y: 112, size: 9, font, color: dark });
  page.drawText('Mariel López – Corretora de Imóveis', { x: 36, y: 32, size: 10, font: bold, color: dark });
  return doc.save();
}

export async function downloadPropertyCard(property: Property, companyName: string): Promise<void> {
  const bytes = await generatePropertyCardPdf(property, companyName);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = `cartao-visita-${property.code}.pdf`; a.click();
  URL.revokeObjectURL(url);
}
