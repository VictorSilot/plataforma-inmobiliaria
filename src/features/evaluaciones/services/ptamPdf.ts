import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import {
  COMPARABLE_SOURCE_LABELS,
  VALUATION_METHOD_LABELS,
  VALUATION_PROPERTY_CONDITION_LABELS,
  VALUATION_PROPERTY_TYPE_LABELS,
  VALUATION_PURPOSE_LABELS,
} from '../types';
import type { PtamData } from './ptam';

/**
 * Generación del PTAM en PDF con pdf-lib (Etapa 10).
 *
 * El PDF se compone en el cliente a partir de los datos reales del
 * sistema (services/ptam.ts). Usa la fuente estándar Helvetica
 * (WinAnsi): cubre los acentos del español y del portugués. Sin
 * renderizador externo ni servicio de terceros.
 *
 * BORRADOR vs FINAL: si la evaluación no tiene aprobación registrada
 * (approved_at NULL), el PDF lleva "BORRADOR — PENDIENTE DE
 * APROBACIÓN" en la primera página y una nota al pie en cada página:
 * nunca se presenta como PTAM final. Si está aprobada, muestra
 * "PTAM APROBADO" con el nombre del aprobador y la fecha. La IA nunca
 * aprueba: la aprobación solo la registra un humano en la aplicación.
 *
 * NOTA DE ARQUITECTURA (docs/arquitectura.md §9): la arquitectura
 * prefiere generar el PDF en una Edge Function y no en el navegador.
 * Todavía no existe infraestructura de Edge Functions en este proyecto,
 * así que la Etapa 10 genera en el cliente según lo asignado; mover la
 * generación al servidor es un pendiente de endurecimiento (Etapa 15).
 * El PTAM generado aún no se sube a Storage (pdf_storage_path queda
 * NULL); el archivo se archiva con el endurecimiento de la Etapa 15,
 * como en las etapas 6–9.
 */

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 52;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BODY_SIZE = 10.5;
const BODY_LEADING = 15;

const GREEN = rgb(0.05, 0.4, 0.29);
const DARK = rgb(0.1, 0.1, 0.1);
const GRAY = rgb(0.4, 0.4, 0.4);
const RED = rgb(0.7, 0.1, 0.1);
const LIGHT_LINE = rgb(0.85, 0.85, 0.85);

function wrapParagraph(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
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

interface Section {
  title: string;
  lines: string[];
}

function formatArea(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value.toLocaleString('pt-BR')} m²`;
}

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return formatBRL(value);
}

/** Construye las secciones de texto del PTAM a partir de los datos reales. */
export function buildPtamSections(data: PtamData): Section[] {
  const { valuation: v } = data;
  const sections: Section[] = [];

  sections.push({
    title: 'Datos de la evaluación',
    lines: [
      `Solicitante: ${v.requester_name}`,
      `Finalidad: ${VALUATION_PURPOSE_LABELS[v.purpose]}`,
      `Método: ${VALUATION_METHOD_LABELS[v.method]}`,
      `Fecha de solicitud: ${formatDate(v.requested_at)}`,
      v.market_data.indice_referencia
        ? `Índice de referencia: ${v.market_data.indice_referencia}`
        : '',
      v.market_data.fuente_datos_mercado
        ? `Fuente de los datos de mercado: ${v.market_data.fuente_datos_mercado}`
        : '',
    ].filter(Boolean),
  });

  sections.push({
    title: 'Inmueble evaluado',
    lines: [
      v.property_title ? `${v.property_code ?? ''} — ${v.property_title}`.trim() : 'Inmueble sin vincular',
      `Dirección: ${v.property_address}`,
      v.property_type ? `Tipo: ${VALUATION_PROPERTY_TYPE_LABELS[v.property_type]}` : '',
      v.property_condition
        ? `Estado de conservación: ${VALUATION_PROPERTY_CONDITION_LABELS[v.property_condition]}`
        : '',
      `Área total: ${formatArea(v.property_total_area_m2)}  ·  Área construida: ${formatArea(v.property_built_area_m2)}`,
      v.property_bedrooms !== null ? `Dormitorios: ${v.property_bedrooms}` : '',
      data.photos.length > 0
        ? `Fotos registradas del inmueble: ${data.photos.length} (ver ficha del inmueble en la plataforma).`
        : 'Fotos registradas del inmueble: ninguna.',
    ].filter(Boolean),
  });

  sections.push({
    title: 'Evaluador',
    lines: [
      v.appraiser_name ? `Evaluador: ${v.appraiser_name}` : 'Evaluador: no asignado',
      v.appraiser_creci ? `CRECI: ${v.appraiser_creci}` : '',
    ].filter(Boolean),
  });

  if (data.rows.length === 0) {
    sections.push({
      title: 'Comparables',
      lines: ['Sin comparables vinculados todavía. Sin comparables no hay cálculo ni valor estimado.'],
    });
  } else {
    const comparableLines: string[] = [];
    data.rows.forEach((row, index) => {
      const c = row.comparable;
      comparableLines.push(
        `Comparable ${index + 1} — ${c.address_neighborhood ?? 'Barrio no informado'} · ${c.address_city ?? ''}`.trim(),
        `  Fuente: ${COMPARABLE_SOURCE_LABELS[c.source]}${c.source_url ? ` — ${c.source_url}` : ''}`,
        `  Tipo: ${c.type ? VALUATION_PROPERTY_TYPE_LABELS[c.type] : '—'}  ·  Área total: ${formatArea(c.total_area_m2)}  ·  Dormitorios: ${c.bedrooms ?? '—'}  ·  Estado: ${c.condition ? VALUATION_PROPERTY_CONDITION_LABELS[c.condition] : '—'}`,
        `  Valor: ${formatMoney(c.value)}${c.value_per_m2 !== null ? `  (${formatMoney(c.value_per_m2)}/m²)` : ''}  ·  Fecha del dato: ${formatDate(c.reference_date)}`,
        c.notes ? `  Notas: ${c.notes}` : '',
      );
    });
    sections.push({ title: 'Comparables (con fuente)', lines: comparableLines.filter(Boolean) });
  }

  const memoryLines: string[] = [];
  if (data.rows.length === 0 || data.totalAdjusted === null) {
    memoryLines.push('Sin memoria de cálculo guardada todavía.');
  } else {
    data.rows.forEach((row, index) => {
      const c = row.comparable;
      memoryLines.push(
        `Comparable ${index + 1}: valor ${formatMoney(c.value)} + ajuste ${formatMoney(row.adjustmentAmount ?? 0)} = ajustado ${formatMoney(row.adjustedValue)}`,
        row.item ? `  ${row.item.description}` : '',
      );
    });
    memoryLines.push(
      `Suma de valores ajustados: ${formatMoney(data.totalAdjusted)}`,
      `Valor estimado (promedio de ${data.rows.length} comparables ajustados): ${formatMoney(data.averageAdjusted)}`,
    );
  }
  sections.push({ title: 'Memoria de cálculo', lines: memoryLines.filter(Boolean) });

  sections.push({
    title: 'Valor concluido',
    lines: [
      `Valor concluido: ${data.conclusionFormatted}`,
      v.conclusion_notes ? `Fundamentación: ${v.conclusion_notes}` : '',
      data.isApproved
        ? `Aprobado por: ${v.approved_by_name ?? '—'} el ${formatDateTime(v.approved_at)}`
        : 'Sin aprobación registrada: este documento es un BORRADOR y no es un PTAM final.',
    ].filter(Boolean),
  });

  return sections;
}

/** Genera el PDF del PTAM y devuelve sus bytes. */
export async function generatePtamPdf(data: PtamData, generatedAt: Date = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const sections = buildPtamSections(data);
  const { valuation: v } = data;

  // Aplana las secciones en líneas con su altura, para paginar.
  interface FlatLine {
    text: string;
    bold: boolean;
    size: number;
    leading: number;
    gapBefore: number;
  }
  const flat: FlatLine[] = [];
  for (const section of sections) {
    flat.push({ text: section.title, bold: true, size: 13, leading: 18, gapBefore: 14 });
    for (const line of section.lines) {
      flat.push({ text: line, bold: false, size: BODY_SIZE, leading: BODY_LEADING, gapBefore: 0 });
    }
  }

  // Altura que ocupa cada línea una vez envuelta (puede ser más de una
  // línea física). La paginación se simula con posiciones Y reales:
  // una página nueva empieza cuando la próxima línea no cabe antes del
  // pie. Así el contenido nunca se sale de la página.
  const footerHeight = 52;
  const contentBottom = MARGIN + footerHeight;
  // Altura real del encabezado de la primera página (suma de los
  // saltos de línea del dibujo de abajo): aprobado 106, borrador 122.
  const headerHeight = data.isApproved ? 106 : 122;
  const firstPageTop = PAGE_HEIGHT - MARGIN - headerHeight;
  const otherPageTop = PAGE_HEIGHT - MARGIN;

  function lineHeight(line: FlatLine): number {
    const wrapped = wrapParagraph(line.text, line.bold ? boldFont : font, line.size, CONTENT_WIDTH);
    return line.gapBefore + Math.max(1, wrapped.length) * line.leading;
  }

  // Simulación: reparte las líneas en páginas.
  const pages: FlatLine[][] = [[]];
  let y = firstPageTop;
  for (const line of flat) {
    const height = lineHeight(line);
    if (y - height < contentBottom && pages[pages.length - 1].length > 0) {
      pages.push([]);
      y = otherPageTop;
    }
    pages[pages.length - 1].push(line);
    y -= height;
  }

  const totalPages = pages.length;
  const footerText = `Generado el ${formatDateTime(generatedAt)}`;

  pages.forEach((lines, pageIndex) => {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let drawY = PAGE_HEIGHT - MARGIN;

    if (pageIndex === 0) {
      page.drawText('PTAM — Parecer Técnico de Avaliação Mercadológica', {
        x: MARGIN,
        y: drawY,
        size: 10,
        font: boldFont,
        color: GREEN,
      });
      drawY -= 20;
      page.drawText(v.property_title ?? 'Evaluación inmobiliaria', {
        x: MARGIN,
        y: drawY,
        size: 16,
        font: boldFont,
        color: DARK,
      });
      drawY -= 16;
      page.drawText(
        `${v.property_code ? `${v.property_code} · ` : ''}${VALUATION_PURPOSE_LABELS[v.purpose]} · ${VALUATION_METHOD_LABELS[v.method]}`,
        { x: MARGIN, y: drawY, size: 10, font, color: GRAY },
      );
      drawY -= 8;
      page.drawLine({
        start: { x: MARGIN, y: drawY },
        end: { x: PAGE_WIDTH - MARGIN, y: drawY },
        thickness: 1,
        color: GREEN,
      });
      drawY -= 20;

      if (data.isApproved) {
        page.drawText('PTAM APROBADO', { x: MARGIN, y: drawY, size: 13, font: boldFont, color: GREEN });
        drawY -= 16;
        page.drawText(
          `Aprobado por ${v.approved_by_name ?? '—'} el ${formatDateTime(v.approved_at)}`,
          { x: MARGIN, y: drawY, size: 10, font, color: DARK },
        );
        drawY -= 8;
      } else {
        page.drawText('BORRADOR — PENDIENTE DE APROBACIÓN', {
          x: MARGIN,
          y: drawY,
          size: 13,
          font: boldFont,
          color: RED,
        });
        drawY -= 16;
        page.drawText('Este documento es un borrador y no es un PTAM final.', {
          x: MARGIN,
          y: drawY,
          size: 10,
          font,
          color: RED,
        });
        drawY -= 16;
        page.drawText('Solo es final cuando un profesional cualificado lo aprueba en la plataforma.', {
          x: MARGIN,
          y: drawY,
          size: 10,
          font,
          color: RED,
        });
        drawY -= 8;
      }
      page.drawLine({
        start: { x: MARGIN, y: drawY },
        end: { x: PAGE_WIDTH - MARGIN, y: drawY },
        thickness: 0.5,
        color: LIGHT_LINE,
      });
      drawY -= 18;
    }

    for (const line of lines) {
      drawY -= line.gapBefore;
      const wrapped = wrapParagraph(line.text, line.bold ? boldFont : font, line.size, CONTENT_WIDTH);
      for (const part of wrapped) {
        page.drawText(part, {
          x: MARGIN,
          y: drawY,
          size: line.size,
          font: line.bold ? boldFont : font,
          color: line.bold ? GREEN : DARK,
        });
        drawY -= line.leading;
      }
    }

    const footerY = MARGIN - 14;
    page.drawText(`Página ${pageIndex + 1} de ${totalPages} — ${footerText}`, {
      x: MARGIN,
      y: footerY,
      size: 9,
      font,
      color: GRAY,
    });
    if (pageIndex === totalPages - 1) {
      page.drawText(
        data.isApproved
          ? 'Documento generado por la Plataforma Inmobiliaria con los datos reales del sistema.'
          : 'BORRADOR: documento no final. La aprobación y la validez corresponden al profesional responsable.',
        {
          x: MARGIN,
          y: footerY - 14,
          size: 8,
          font,
          color: GRAY,
        },
      );
    }
  });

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
