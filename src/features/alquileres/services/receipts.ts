import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatBRL, formatDate } from '@/lib/utils';
import type { ReceiptBreakdown } from './money';

/**
 * Recibo en PDF (Etapa 7).
 *
 * Se genera en el navegador con pdf-lib (documento estructurado, ver
 * docs/arquitectura.md §9.2). El PDF refleja el desglose calculado por
 * services/money.ts con los datos reales del sistema; nunca se rellena
 * con valores inventados.
 *
 * Idioma: español (idioma de la interfaz). Queda pendiente la decisión
 * de la Etapa 6 sobre si los recibos deben ir en portugués por
 * exigencia legal brasileña (plan de ejecución, decisión 9).
 */

const MARGIN = 56;
const LINE_HEIGHT = 18;

function brl(value: number): string {
  return formatBRL(value);
}

/** Genera el PDF del recibo y devuelve sus bytes. */
export async function buildReceiptPdf(
  breakdown: ReceiptBreakdown,
  companyName: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const black = rgb(0.1, 0.1, 0.1);
  const muted = rgb(0.35, 0.35, 0.35);
  const accent = rgb(0.04, 0.45, 0.32); // verde de la plataforma

  let y = height - MARGIN;

  const text = (
    value: string,
    options: { x?: number; y?: number; size?: number; useFont?: typeof font; color?: typeof black } = {},
  ) => {
    page.drawText(value, {
      x: options.x ?? MARGIN,
      y: options.y ?? y,
      size: options.size ?? 11,
      font: options.useFont ?? font,
      color: options.color ?? black,
    });
  };

  text('RECIBO DE ALQUILER', { size: 18, useFont: bold, color: accent });
  y -= 24;
  text(companyName, { size: 12, useFont: bold });
  y -= LINE_HEIGHT;
  text(`Recibo n.º ${breakdown.receiptNumber}  ·  Mes de referencia: ${breakdown.referenceMonth}`, {
    size: 11,
    color: muted,
  });
  y -= LINE_HEIGHT;
  text(`Fecha de pago: ${formatDate(breakdown.paidAt)}`, { size: 11, color: muted });
  y -= 28;

  text('Inquilino', { size: 10, color: muted });
  y -= LINE_HEIGHT;
  text(breakdown.tenantName, { size: 12, useFont: bold });
  y -= LINE_HEIGHT;
  text(breakdown.propertyTitle, { size: 11, color: muted });
  y -= 28;

  const row = (label: string, value: string, isBold = false) => {
    text(label, { size: 11, useFont: isBold ? bold : font });
    text(value, { x: width - MARGIN - bold.widthOfTextAtSize(value, 11), size: 11, useFont: isBold ? bold : font });
    y -= LINE_HEIGHT;
  };

  text('DESGLOSE', { size: 10, color: muted, useFont: bold });
  y -= LINE_HEIGHT;
  row('Valor original del alquiler', brl(breakdown.originalValue));
  row('Fecha de vencimiento', formatDate(breakdown.dueDate));
  row('Fecha efectiva de pago', formatDate(breakdown.paidAt));
  row('Días de atraso', String(breakdown.daysLate));
  if (breakdown.hasLateRule) {
    row('Multa aplicada', brl(breakdown.fineValue));
    row('Interés aplicado', brl(breakdown.interestValue));
  } else {
    row('Multa / interés', 'Sin regla de mora configurada');
  }
  if (breakdown.correctionValue !== 0) row('Corrección monetaria', brl(breakdown.correctionValue));
  if (breakdown.discountValue !== 0) row('Descuento autorizado', `− ${brl(breakdown.discountValue)}`);
  y -= 6;
  row('Total a pagar', brl(breakdown.totalDue), true);
  row('Total pagado', brl(breakdown.totalPaid), true);
  row('Saldo pendiente', brl(breakdown.pendingBalance), true);

  y -= 28;
  text('Este recibo registra un pago manual. La plataforma no procesa', { size: 10, color: muted });
  y -= 14;
  text('pagos bancarios: el cobro se registra a mano con su comprobante.', { size: 10, color: muted });

  return pdf.save();
}

/** Descarga los bytes del PDF como archivo en el navegador. */
export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
