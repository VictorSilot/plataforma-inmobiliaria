import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatDateTime } from '@/lib/utils';
import type { TemplateLanguage } from '../types';

/**
 * Generación de PDF del documento de contrato con pdf-lib (Etapa 6).
 *
 * El PDF se compone en el cliente a partir del texto ya rellenado (los
 * marcadores {{campo}} se sustituyen antes, en services/variables.ts).
 * Usa la fuente estándar Helvetica (WinAnsi): cubre los acentos del
 * español y del portugués. Sin renderizador externo ni servicio de
 * terceros.
 *
 * NOTA DE ARQUITECTURA (docs/arquitectura.md §9): la arquitectura
 * prefiere generar el PDF en una Edge Function y no en el navegador.
 * Todavía no existe infraestructura de Edge Functions en este proyecto,
 * así que la Etapa 6 genera en el cliente según lo asignado; mover la
 * generación al servidor es un pendiente de endurecimiento (Etapa 15).
 */

export interface GenerateContractPdfInput {
  /** Título del contrato (p. ej. "Contrato de alquiler — APT-9001"). */
  title: string;
  /** Nombre de la plantilla de origen. */
  templateName: string;
  /** Idioma del documento (campo `language` de la plantilla). */
  language: TemplateLanguage;
  /** Texto ya rellenado del contrato. */
  body: string;
  /** Número de versión del documento. */
  version: number;
  /** Fecha de generación (por defecto, ahora). */
  generatedAt?: Date;
}

const PDF_LABELS: Record<
  TemplateLanguage,
  { contract: string; template: string; version: string; generatedOn: string; page: string; of: string; notice: string }
> = {
  es: {
    contract: 'Contrato',
    template: 'Plantilla',
    version: 'Versión',
    generatedOn: 'Generado el',
    page: 'Página',
    of: 'de',
    notice:
      'Documento generado por la Plataforma Inmobiliaria. La firma y la validez legal corresponden a las partes.',
  },
  pt: {
    contract: 'Contrato',
    template: 'Modelo',
    version: 'Versão',
    generatedOn: 'Gerado em',
    page: 'Página',
    of: 'de',
    notice:
      'Documento gerado pela Plataforma Imobiliária. A assinatura e a validade legal cabem às partes.',
  },
};

/** Ancho A4 en puntos. */
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BODY_SIZE = 11;
const BODY_LEADING = 16;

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
    // Palabra más larga que la línea: se corta por caracteres.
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

/** Divide el cuerpo en líneas con su altura, respetando párrafos y saltos. */
function layoutBody(body: string, font: PDFFont): string[] {
  const lines: string[] = [];
  for (const paragraph of body.split('\n')) {
    if (paragraph.trim() === '') {
      lines.push('');
      continue;
    }
    lines.push(...wrapParagraph(paragraph, font, BODY_SIZE, CONTENT_WIDTH));
  }
  return lines;
}

/** Genera el PDF del contrato y devuelve sus bytes. */
export async function generateContractPdf(input: GenerateContractPdfInput): Promise<Uint8Array> {
  const labels = PDF_LABELS[input.language];
  const generatedAt = input.generatedAt ?? new Date();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const bodyLines = layoutBody(input.body, font);
  const headerHeight = 74;
  const footerHeight = 36;
  const firstPageCapacity = Math.floor((PAGE_HEIGHT - MARGIN * 2 - headerHeight - footerHeight) / BODY_LEADING);
  const pageCapacity = Math.floor((PAGE_HEIGHT - MARGIN * 2 - footerHeight) / BODY_LEADING);

  // Paginación: primera página con encabezado, resto sin él.
  const pages: string[][] = [];
  let remaining = bodyLines;
  let first = true;
  while (remaining.length > 0) {
    const capacity = first ? firstPageCapacity : pageCapacity;
    pages.push(remaining.slice(0, capacity));
    remaining = remaining.slice(capacity);
    first = false;
  }
  if (pages.length === 0) pages.push([]);

  const totalPages = pages.length;
  const footerText = `${labels.generatedOn} ${formatDateTime(generatedAt)}`;

  pages.forEach((lines, pageIndex) => {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let y = PAGE_HEIGHT - MARGIN;

    if (pageIndex === 0) {
      page.drawText(labels.contract, { x: MARGIN, y, size: 10, font: boldFont, color: rgb(0.05, 0.4, 0.29) });
      y -= 20;
      page.drawText(input.title, { x: MARGIN, y, size: 16, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      y -= 16;
      page.drawText(`${labels.template}: ${input.templateName}  ·  ${labels.version} ${input.version}`, {
        x: MARGIN,
        y,
        size: 10,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      y -= 8;
      page.drawLine({
        start: { x: MARGIN, y },
        end: { x: PAGE_WIDTH - MARGIN, y },
        thickness: 1,
        color: rgb(0.05, 0.4, 0.29),
      });
      y -= 22;
    }

    for (const line of lines) {
      page.drawText(line, { x: MARGIN, y, size: BODY_SIZE, font, color: rgb(0.1, 0.1, 0.1) });
      y -= BODY_LEADING;
    }

    const footerY = MARGIN - 14;
    page.drawText(`${labels.page} ${pageIndex + 1} ${labels.of} ${totalPages} — ${footerText}`, {
      x: MARGIN,
      y: footerY,
      size: 9,
      font,
      color: rgb(0.45, 0.45, 0.45),
    });
    if (pageIndex === totalPages - 1) {
      page.drawText(labels.notice, {
        x: MARGIN,
        y: footerY - 14,
        size: 8,
        font,
        color: rgb(0.45, 0.45, 0.45),
      });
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
