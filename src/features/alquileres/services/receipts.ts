import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatBRL, formatDate } from '@/lib/utils';
import type { ReceiptBreakdown } from './money';

/**
 * Recibo em PDF (Etapa 7).
 *
 * É gerado no navegador com pdf-lib (documento estruturado, ver
 * docs/arquitectura.md §9.2). O PDF reflete o detalhamento calculado por
 * services/money.ts com os dados reais do sistema; nunca é preenchido
 * com valores inventados.
 *
 * Idioma: português (idioma da interface). Fica pendente a decisão
 * da Etapa 6 sobre se os recibos devem ir em português por
 * exigência legal brasileira (plano de execução, decisão 9).
 */

const MARGIN = 56;
const LINE_HEIGHT = 18;

function brl(value: number): string {
  return formatBRL(value);
}

/** Gera o PDF do recibo e retorna seus bytes. */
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
  const accent = rgb(0.04, 0.45, 0.32); // verde da plataforma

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

  text('RECIBO DE ALUGUEL', { size: 18, useFont: bold, color: accent });
  y -= 24;
  text(companyName, { size: 12, useFont: bold });
  y -= LINE_HEIGHT;
  text(`Recibo n.º ${breakdown.receiptNumber}  ·  Mês de referência: ${breakdown.referenceMonth}`, {
    size: 11,
    color: muted,
  });
  y -= LINE_HEIGHT;
  text(`Data de pagamento: ${formatDate(breakdown.paidAt)}`, { size: 11, color: muted });
  y -= 28;

  text('Locatário', { size: 10, color: muted });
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

  text('DETALHAMENTO', { size: 10, color: muted, useFont: bold });
  y -= LINE_HEIGHT;
  row('Valor original do aluguel', brl(breakdown.originalValue));
  row('Data de vencimento', formatDate(breakdown.dueDate));
  row('Data efetiva de pagamento', formatDate(breakdown.paidAt));
  row('Dias de atraso', String(breakdown.daysLate));
  if (breakdown.hasLateRule) {
    row('Multa aplicada', brl(breakdown.fineValue));
    row('Juros aplicados', brl(breakdown.interestValue));
  } else {
    row('Multa / juros', 'Sem regra de mora configurada');
  }
  if (breakdown.correctionValue !== 0) row('Correção monetária', brl(breakdown.correctionValue));
  if (breakdown.discountValue !== 0) row('Desconto autorizado', `− ${brl(breakdown.discountValue)}`);
  y -= 6;
  row('Total a pagar', brl(breakdown.totalDue), true);
  row('Total pago', brl(breakdown.totalPaid), true);
  row('Saldo pendente', brl(breakdown.pendingBalance), true);

  y -= 28;
  text('Este recibo registra um pagamento manual. A plataforma não processa', { size: 10, color: muted });
  y -= 14;
  text('pagamentos bancários: a cobrança é registrada manualmente com seu comprovante.', { size: 10, color: muted });

  return pdf.save();
}

/** Baixa os bytes do PDF como arquivo no navegador. */
export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
