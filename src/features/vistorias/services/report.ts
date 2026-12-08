import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDateTime } from '@/lib/utils';
import type { Inspection, InspectionItem } from '../types';
import { ITEM_CONDITION_LABELS, INSPECTION_STATUS_LABELS, INSPECTION_TYPE_LABELS } from '../types';
import type { ComparisonSummary } from './comparison';
import { isPendingPhotoPath } from './photos';

/**
 * Informe de vistoria en PDF (Etapa 8).
 *
 * Se genera en el navegador con pdf-lib (documento estructurado, ver
 * docs/arquitectura.md §9.2), con el mismo patrón de la Etapa 6
 * (contratos/services/pdf.ts). El PDF refleja los datos reales del
 * sistema; nunca se rellena con valores inventados.
 *
 * Qué muestra y qué NO hace:
 * - Muestra los ítems por ambiente con su estado, descripción y fotos
 *   (cuántas hay y cuántas están pendientes de subir).
 * - Si la vistoria es de salida y existe la de entrada, muestra la
 *   comparación ítem por ítem con las diferencias marcadas.
 * - Muestra quién confirmó y cuándo, por parte.
 * - NO valora daños en dinero y NO concluye automáticamente si una
 *   diferencia es desgaste normal, daño preexistente o daño posterior:
 *   el informe registra hechos y diferencias, y dice explícitamente
 *   que esa clasificación exige revisión humana. La nota de
 *   comparación, cuando una persona la escribió, se muestra como tal.
 *
 * NOTA DE ARQUITECTURA (docs/arquitectura.md §9): la arquitectura
 * prefiere generar el PDF en una Edge Function y no en el navegador.
 * Todavía no existe infraestructura de Edge Functions en este proyecto,
 * así que la Etapa 8 genera en el cliente según lo asignado; mover la
 * generación al servidor es un pendiente de endurecimiento (Etapa 15).
 */

export interface InspectionReportInput {
  inspection: Inspection;
  items: InspectionItem[];
  companyName: string;
  propertyTitle: string;
  propertyCode: string;
  rentalLabel: string | null;
  inspectorName: string | null;
  /** Comparación con la vistoria de entrada (solo para salidas con entrada). */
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
      page.drawText(`Página ${index + 1} de ${total} — Generado el ${formatDateTime(this.generatedAt)}`, {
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
  if (paths.length === 0) return 'Sin fotos';
  const pending = paths.filter((p) => isPendingPhotoPath(p)).length;
  if (pending === paths.length) return `${paths.length} foto(s) pendiente(s) de subir`;
  if (pending > 0) return `${paths.length} foto(s) (${pending} pendiente(s) de subir)`;
  return `${paths.length} foto(s)`;
}

/** Genera el informe de vistoria en PDF y devuelve sus bytes. */
export async function buildInspectionReportPdf(input: InspectionReportInput): Promise<Uint8Array> {
  const { inspection, items } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const writer = new ReportWriter(doc, font, bold, generatedAt);

  const typeLabel = INSPECTION_TYPE_LABELS[inspection.type];
  writer.heading(`INFORME DE VISTORIA — ${typeLabel.toUpperCase()}`);
  writer.paragraph(input.companyName, { bold: true, size: 12 });
  writer.paragraph(
    `Inmueble: ${input.propertyTitle} (${input.propertyCode})`,
  );
  if (input.rentalLabel) writer.paragraph(`Alquiler: ${input.rentalLabel}`);
  writer.paragraph(
    `Fecha de la vistoria: ${formatDateTime(inspection.inspection_date)}  ·  Estado: ${INSPECTION_STATUS_LABELS[inspection.status]}`,
  );
  if (input.inspectorName) writer.paragraph(`Inspector: ${input.inspectorName}`);
  if (inspection.general_notes) {
    writer.spacer();
    writer.paragraph(`Observaciones generales: ${inspection.general_notes}`);
  }
  writer.spacer();

  // Ítems por ambiente.
  writer.heading('ÍTEMS POR AMBIENTE');
  const rooms = [...new Set(items.map((item) => item.room))];
  if (items.length === 0) {
    writer.paragraph('Esta vistoria no tiene ítems registrados.', { color: MUTED });
  }
  for (const room of rooms) {
    writer.subheading(room);
    for (const item of items.filter((i) => i.room === room)) {
      const line = `${item.element} — ${ITEM_CONDITION_LABELS[item.condition]} — ${photoSummary(item.photo_storage_paths)}`;
      writer.bullet(line);
      if (item.description) writer.paragraph(`Descripción: ${item.description}`, { color: MUTED });
      if (item.comparison_note) {
        writer.paragraph(`Nota de revisión (criterio humano): ${item.comparison_note}`, { color: MUTED });
      }
    }
  }
  writer.spacer();

  // Comparación entrada/salida.
  if (input.comparison) {
    const { entryInspection, summary } = input.comparison;
    writer.heading('COMPARACIÓN CON LA VISTORIA DE ENTRADA');
    writer.paragraph(
      `Vistoria de entrada del ${formatDateTime(entryInspection.inspection_date)}. ` +
        `Ítems comparados: ${summary.total} — Sin cambio: ${summary.same} — Diferencias: ${summary.changed} — ` +
        `Solo en la entrada: ${summary.onlyEntry} — Solo en la salida: ${summary.onlyExit}.`,
    );
    writer.spacer();
    const differences = summary.rows.filter((row) => row.status !== 'same');
    if (differences.length === 0) {
      writer.paragraph('No hay diferencias entre la entrada y la salida.', { color: MUTED });
    }
    for (const row of differences) {
      const entry = row.entryCondition ? ITEM_CONDITION_LABELS[row.entryCondition] : '—';
      const exit = row.exitCondition ? ITEM_CONDITION_LABELS[row.exitCondition] : '—';
      writer.bullet(
        `${row.room} — ${row.element}: entrada ${entry} / salida ${exit}`,
        { color: row.status === 'changed' ? DANGER : INK },
      );
      if (row.exitDescription) writer.paragraph(`En la salida: ${row.exitDescription}`, { color: MUTED });
      if (row.comparisonNote) {
        writer.paragraph(`Nota de revisión (criterio humano): ${row.comparisonNote}`, { color: MUTED });
      } else {
        writer.paragraph('Sin nota de revisión: la clasificación de esta diferencia está pendiente.', {
          color: MUTED,
        });
      }
    }
    writer.spacer();
  }

  // Confirmaciones.
  writer.heading('CONFIRMACIONES');
  const confirmations: Array<{ party: string; name: string | null; at: string | null }> = [
    { party: 'Propietario', name: inspection.confirmed_by_owner_name, at: inspection.confirmed_by_owner_at },
    { party: 'Inquilino', name: inspection.confirmed_by_tenant_name, at: inspection.confirmed_by_tenant_at },
    { party: 'Inspector', name: inspection.confirmed_by_inspector_name, at: inspection.confirmed_by_inspector_at },
  ];
  for (const confirmation of confirmations) {
    if (confirmation.name && confirmation.at) {
      writer.paragraph(
        `${confirmation.party}: ${confirmation.name} — ${formatDateTime(confirmation.at)}`,
      );
    } else {
      writer.paragraph(`${confirmation.party}: pendiente de confirmación`, { color: MUTED });
    }
  }
  writer.spacer();

  // Aviso: hechos, no conclusiones.
  writer.heading('AVISO');
  writer.paragraph(
    'Este informe registra los hechos observados en la vistoria y las diferencias respecto a la ' +
      'vistoria de entrada, cuando existe. No incluye valoración de daños en dinero ni concluye ' +
      'automáticamente si una diferencia es desgaste normal, daño preexistente o daño posterior: ' +
      'esa clasificación exige revisión humana y, en su caso, se registra como nota de revisión ' +
      'en el ítem. Los ítems que ya estaban dañados en la entrada y siguen igual se muestran como ' +
      '"Sin cambio": el daño ya existía antes del alquiler.',
  );

  writer.finish();
  return doc.save();
}

/** Descarga unos bytes de PDF en el navegador con el nombre indicado. */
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
