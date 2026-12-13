import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDateTime } from '@/lib/utils';
import type { Inspection, InspectionItem } from '../types';
import { ITEM_CONDITION_LABELS, INSPECTION_STATUS_LABELS, INSPECTION_TYPE_LABELS } from '../types';
import type { ComparisonSummary } from './comparison';
import { isPendingPhotoPath } from './photos';

/**
 * Relatório de vistoria em PDF (Etapa 8).
 *
 * É gerado no navegador com pdf-lib (documento estruturado, ver
 * docs/arquitectura.md §9.2), com o mesmo padrão da Etapa 6
 * (contratos/services/pdf.ts). O PDF reflete os dados reais do
 * sistema; nunca é preenchido com valores inventados.
 *
 * O que mostra e o que NÃO faz:
 * - Mostra os itens por ambiente com seu estado, descrição e fotos
 *   (quantas há e quantas estão pendentes de envio).
 * - Se a vistoria é de saída e existe a de entrada, mostra a
 *   comparação item por item com as diferenças marcadas.
 * - Mostra quem confirmou e quando, por parte.
 * - NÃO avalia danos em dinheiro e NÃO conclui automaticamente se uma
 *   diferença é desgaste normal, dano preexistente ou dano posterior:
 *   o relatório registra fatos e diferenças, e diz explicitamente
 *   que essa classificação exige revisão humana. A nota de
 *   comparação, quando uma pessoa a escreveu, é mostrada como tal.
 *
 * NOTA DE ARQUITETURA (docs/arquitectura.md §9): a arquitetura
 * prefere gerar o PDF em uma Edge Function e não no navegador.
 * Ainda não existe infraestrutura de Edge Functions neste projeto,
 * por isso a Etapa 8 gera no cliente conforme o atribuído; mover a
 * geração ao servidor é um pendente de endurecimento (Etapa 15).
 */

export interface InspectionReportInput {
  inspection: Inspection;
  items: InspectionItem[];
  companyName: string;
  propertyTitle: string;
  propertyCode: string;
  rentalLabel: string | null;
  inspectorName: string | null;
  /** Comparação com a vistoria de entrada (só para saídas com entrada). */
  comparison?: {
    entryInspection: Inspection;
    summary: ComparisonSummary;
  };
  generatedAt?: Date;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BODY_SIZE = 10.5;
const BODY_LEADING = 15;
const FOOTER_Y = MARGIN - 16;

const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);
const ACCENT = rgb(0.05, 0.4, 0.29);
const DANGER = rgb(0.6, 0.1, 0.1);

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, size) > maxWidth) {
      let rest = word;
      while (rest) {
        let cut = rest.length;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = '';
    } else {
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class ReportWriter {
  private doc: PDFDocument;
  private font: PDFFont;
  private bold: PDFFont;
  private page: PDFPage;
  private y: number;
  private pageCount = 0;
  private generatedAt: Date;

  constructor(doc: PDFDocument, font: PDFFont, bold: PDFFont, generatedAt: Date) {
    this.doc = doc;
    this.font = font;
    this.bold = bold;
    this.generatedAt = generatedAt;
    this.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pageCount = 1;
    this.y = PAGE_HEIGHT - MARGIN;
  }

  private ensureSpace(lines = 1): void {
    if (this.y - lines * BODY_LEADING < MARGIN + 24) {
      this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      this.pageCount += 1;
      this.y = PAGE_HEIGHT - MARGIN;
    }
  }

  heading(text: string): void {
    this.ensureSpace(2);
    this.y -= 6;
    this.page.drawText(text, { x: MARGIN, y: this.y, size: 13, font: this.bold, color: ACCENT });
    this.y -= 20;
  }

  subheading(text: string): void {
    this.ensureSpace(2);
    this.y -= 4;
    this.page.drawText(text, { x: MARGIN, y: this.y, size: 11, font: this.bold, color: INK });
    this.y -= BODY_LEADING + 2;
  }

  paragraph(text: string, options: { bold?: boolean; color?: typeof INK; size?: number } = {}): void {
    const size = options.size ?? BODY_SIZE;
    const font = options.bold ? this.bold : this.font;
    const lines = wrapText(text, font, size, CONTENT_WIDTH);
    this.ensureSpace(lines.length);
    for (const line of lines) {
      this.page.drawText(line, { x: MARGIN, y: this.y, size, font, color: options.color ?? INK });
      this.y -= BODY_LEADING;
    }
  }

  bullet(text: string, options: { boldPrefix?: string; color?: typeof INK } = {}): void {
    const prefix = options.boldPrefix ? `${options.boldPrefix} ` : '';
    const lines = wrapText(`${prefix}${text}`, this.font, BODY_SIZE, CONTENT_WIDTH - 14);
    this.ensureSpace(lines.length);
    lines.forEach((line, index) => {
      this.page.drawText(index === 0 ? '•  ' : '    ', {
        x: MARGIN,
        y: this.y,
        size: BODY_SIZE,
        font: this.font,
        color: options.color ?? INK,
      });
      this.page.drawText(line, {
        x: MARGIN + 14,
        y: this.y,
        size: BODY_SIZE,
        font: this.font,
        color: options.color ?? INK,
      });
      this.y -= BODY_LEADING;
    });
  }

  spacer(lines = 1): void {
    this.y -= BODY_LEADING * lines;
  }

  finish(): number {
    const total = this.pageCount;
    this.doc.getPages().forEach((page, index) => {
      page.drawText(`Página ${index + 1} de ${total} — Gerado em ${formatDateTime(this.generatedAt)}`, {
        x: MARGIN,
        y: FOOTER_Y,
        size: 9,
        font: this.font,
        color: MUTED,
      });
    });
    return total;
  }
}

function photoSummary(paths: string[]): string {
  if (paths.length === 0) return 'Sem fotos';
  const pending = paths.filter((p) => isPendingPhotoPath(p)).length;
  if (pending === paths.length) return `${paths.length} foto(s) pendente(s) de envio`;
  if (pending > 0) return `${paths.length} foto(s) (${pending} pendente(s) de envio)`;
  return `${paths.length} foto(s)`;
}

/** Gera o relatório de vistoria em PDF e retorna seus bytes. */
export async function buildInspectionReportPdf(input: InspectionReportInput): Promise<Uint8Array> {
  const { inspection, items } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const writer = new ReportWriter(doc, font, bold, generatedAt);

  const typeLabel = INSPECTION_TYPE_LABELS[inspection.type];
  writer.heading(`RELATÓRIO DE VISTORIA — ${typeLabel.toUpperCase()}`);
  writer.paragraph(input.companyName, { bold: true, size: 12 });
  writer.paragraph(
    `Imóvel: ${input.propertyTitle} (${input.propertyCode})`,
  );
  if (input.rentalLabel) writer.paragraph(`Locação: ${input.rentalLabel}`);
  writer.paragraph(
    `Data da vistoria: ${formatDateTime(inspection.inspection_date)}  ·  Estado: ${INSPECTION_STATUS_LABELS[inspection.status]}`,
  );
  if (input.inspectorName) writer.paragraph(`Inspetor: ${input.inspectorName}`);
  if (inspection.general_notes) {
    writer.spacer();
    writer.paragraph(`Observações gerais: ${inspection.general_notes}`);
  }
  writer.spacer();

  // Itens por ambiente.
  writer.heading('ITENS POR AMBIENTE');
  const rooms = [...new Set(items.map((item) => item.room))];
  if (items.length === 0) {
    writer.paragraph('Esta vistoria não tem itens registrados.', { color: MUTED });
  }
  for (const room of rooms) {
    writer.subheading(room);
    for (const item of items.filter((i) => i.room === room)) {
      const line = `${item.element} — ${ITEM_CONDITION_LABELS[item.condition]} — ${photoSummary(item.photo_storage_paths)}`;
      writer.bullet(line);
      if (item.description) writer.paragraph(`Descrição: ${item.description}`, { color: MUTED });
      if (item.comparison_note) {
        writer.paragraph(`Nota de revisão (critério humano): ${item.comparison_note}`, { color: MUTED });
      }
    }
  }
  writer.spacer();

  // Comparação entrada/saída.
  if (input.comparison) {
    const { entryInspection, summary } = input.comparison;
    writer.heading('COMPARAÇÃO COM A VISTORIA DE ENTRADA');
    writer.paragraph(
      `Vistoria de entrada de ${formatDateTime(entryInspection.inspection_date)}. ` +
        `Itens comparados: ${summary.total} — Sem alteração: ${summary.same} — Diferenças: ${summary.changed} — ` +
        `Só na entrada: ${summary.onlyEntry} — Só na saída: ${summary.onlyExit}.`,
    );
    writer.spacer();
    const differences = summary.rows.filter((row) => row.status !== 'same');
    if (differences.length === 0) {
      writer.paragraph('Não há diferenças entre a entrada e a saída.', { color: MUTED });
    }
    for (const row of differences) {
      const entry = row.entryCondition ? ITEM_CONDITION_LABELS[row.entryCondition] : '—';
      const exit = row.exitCondition ? ITEM_CONDITION_LABELS[row.exitCondition] : '—';
      writer.bullet(
        `${row.room} — ${row.element}: entrada ${entry} / saída ${exit}`,
        { color: row.status === 'changed' ? DANGER : INK },
      );
      if (row.exitDescription) writer.paragraph(`Na saída: ${row.exitDescription}`, { color: MUTED });
      if (row.comparisonNote) {
        writer.paragraph(`Nota de revisão (critério humano): ${row.comparisonNote}`, { color: MUTED });
      } else {
        writer.paragraph('Sem nota de revisão: a classificação desta diferença está pendente.', {
          color: MUTED,
        });
      }
    }
    writer.spacer();
  }

  // Confirmações.
  writer.heading('CONFIRMAÇÕES');
  const confirmations: Array<{ party: string; name: string | null; at: string | null }> = [
    { party: 'Proprietário', name: inspection.confirmed_by_owner_name, at: inspection.confirmed_by_owner_at },
    { party: 'Locatário', name: inspection.confirmed_by_tenant_name, at: inspection.confirmed_by_tenant_at },
    { party: 'Inspetor', name: inspection.confirmed_by_inspector_name, at: inspection.confirmed_by_inspector_at },
  ];
  for (const confirmation of confirmations) {
    if (confirmation.name && confirmation.at) {
      writer.paragraph(
        `${confirmation.party}: ${confirmation.name} — ${formatDateTime(confirmation.at)}`,
      );
    } else {
      writer.paragraph(`${confirmation.party}: pendente de confirmação`, { color: MUTED });
    }
  }
  writer.spacer();

  // Aviso: fatos, não conclusões.
  writer.heading('AVISO');
  writer.paragraph(
    'Este relatório registra os fatos observados na vistoria e as diferenças em relação à ' +
      'vistoria de entrada, quando existe. Não inclui avaliação de danos em dinheiro nem conclui ' +
      'automaticamente se uma diferença é desgaste normal, dano preexistente ou dano posterior: ' +
      'essa classificação exige revisão humana e, se for o caso, se registra como nota de revisão ' +
      'no item. Os itens que já estavam danificados na entrada e continuam iguais são mostrados como ' +
      '"Sem alteração": o dano já existia antes da locação.',
  );

  writer.finish();
  return doc.save();
}

/** Baixa os bytes de PDF no navegador com o nome indicado. */
export function downloadPdfBytes(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
