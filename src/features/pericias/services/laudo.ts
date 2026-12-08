import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import type { LaudoDraftSections } from '../types';

/**
 * Generación del laudo pericial en PDF con pdf-lib (Etapa 11).
 *
 * REGLA DE ORO: la aplicación NUNCA escribe conclusiones técnicas por
 * sí misma. El PDF se compone SOLO de:
 *   1. los datos del expediente (número de proceso, tribunal, partes,
 *      objeto, honorarios tal como los introdujo el usuario), y
 *   2. las secciones redactadas por el perito (`laudo_draft`) y las
 *      respuestas a los quesitos que el perito escribió.
 *
 * Si una sección está vacía, el PDF dice explícitamente que está
 * pendiente de redacción por el perito — nunca se rellena con texto
 * inventado. Mientras el laudo no esté aprobado (`draft === true`),
 * cada página lleva la marca BORRADOR y el aviso de que el documento
 * no es definitivo.
 *
 * NOTA DE ARQUITECTURA (docs/arquitectura.md §9): la arquitectura
 * prefiere generar el PDF en una Edge Function y no en el navegador.
 * Todavía no existe infraestructura de Edge Functions en este proyecto,
 * así que la Etapa 11 genera en el cliente según lo asignado (mismo
 * precedente que las Etapas 6–9); mover la generación al servidor es
 * un pendiente de endurecimiento (Etapa 15).
 */

export interface LaudoQuestionLine {
  askedByLabel: string;
  question: string;
  answer: string | null;
}

export interface LaudoDiligenceLine {
  typeLabel: string;
  description: string | null;
  scheduledAt: string | null;
  doneAt: string | null;
  statusLabel: string;
}

export interface GenerateLaudoPdfInput {
  caseNumber: string;
  court: string | null;
  vara: string | null;
  comarca: string | null;
  object: string;
  appointmentDate: string | null;
  plaintiffName: string | null;
  defendantName: string | null;
  plaintiffLawyerName: string | null;
  defendantLawyerName: string | null;
  expertName: string | null;
  feesValue: number | null;
  feesStatusLabel: string | null;
  questions: LaudoQuestionLine[];
  diligences: LaudoDiligenceLine[];
  /** Secciones redactadas por el perito (pueden estar vacías). */
  sections: LaudoDraftSections;
  /** true = borrador (marca BORRADOR en cada página). */
  draft: boolean;
  generatedAt?: Date;
}

const PENDING_SECTION = 'Pendiente de redacción por el perito.';

function sectionText(value: string | undefined, pendingNote: string): string {
  const text = (value ?? '').trim();
  return text ? text : `${PENDING_SECTION} ${pendingNote}`;
}

/**
 * Compone el cuerpo del laudo como texto plano (función pura, probada
 * en tests/features/pericias/laudo.test.ts). Es la única fuente del
 * contenido del PDF: si un dato no está aquí, no aparece en el PDF.
 */
export function composeLaudoText(input: GenerateLaudoPdfInput): string {
  const lines: string[] = [];
  const valueOrDash = (value: string | null | undefined) => value?.trim() || '—';

  lines.push('EXPEDIENTE');
  lines.push(`Proceso: ${input.caseNumber}`);
  lines.push(`Tribunal: ${valueOrDash(input.court)}`);
  lines.push(`Vara: ${valueOrDash(input.vara)}`);
  lines.push(`Comarca: ${valueOrDash(input.comarca)}`);
  lines.push(
    `Fecha de nombramiento: ${input.appointmentDate ? formatDate(input.appointmentDate) : '—'}`,
  );
  lines.push(`Demandante: ${valueOrDash(input.plaintiffName)}`);
  lines.push(`Demandado: ${valueOrDash(input.defendantName)}`);
  lines.push(`Abogado/a demandante: ${valueOrDash(input.plaintiffLawyerName)}`);
  lines.push(`Abogado/a demandado: ${valueOrDash(input.defendantLawyerName)}`);
  lines.push(`Perito designado: ${valueOrDash(input.expertName)}`);
  lines.push('');
  lines.push('OBJETO DE LA PERICIA');
  lines.push(input.object);
  lines.push('');
  lines.push('INTRODUCCIÓN');
  lines.push(sectionText(input.sections.introduccion, 'La introducción la redacta el perito.'));
  lines.push('');
  lines.push('METODOLOGÍA');
  lines.push(sectionText(input.sections.metodologia, 'La metodología la describe el perito.'));
  lines.push('');
  lines.push('QUESITOS Y RESPUESTAS');
  if (input.questions.length === 0) {
    lines.push('No hay quesitos registrados en el expediente.');
  } else {
    input.questions.forEach((q, index) => {
      lines.push(`${index + 1}. [${q.askedByLabel}] ${q.question}`);
      lines.push(`Respuesta: ${q.answer?.trim() || 'Sin respuesta registrada.'}`);
    });
  }
  lines.push('');
  lines.push('DILIGENCIAS REALIZADAS');
  if (input.diligences.length === 0) {
    lines.push('No hay diligencias registradas en el expediente.');
  } else {
    input.diligences.forEach((d, index) => {
      const when = d.doneAt
        ? `realizada el ${formatDate(d.doneAt)}`
        : d.scheduledAt
          ? `agendada para el ${formatDate(d.scheduledAt)}`
          : 'sin fecha';
      lines.push(
        `${index + 1}. ${d.typeLabel} — ${d.statusLabel} (${when}). ${d.description?.trim() || 'Sin descripción.'}`,
      );
    });
  }
  lines.push('');
  lines.push('CONCLUSIÓN');
  lines.push(
    sectionText(
      input.sections.conclusion,
      'Este laudo no contiene conclusiones técnicas hasta que el perito las redacte y apruebe.',
    ),
  );
  lines.push('');
  lines.push('ACLARACIONES');
  lines.push(sectionText(input.sections.aclaraciones, 'Sin aclaraciones registradas por el perito.'));
  lines.push('');
  lines.push('HONORARIOS PERICIALES');
  if (input.feesValue === null || input.feesValue === undefined) {
    lines.push('Honorarios: no informados.');
  } else {
    lines.push(
      `Honorarios: ${formatBRL(input.feesValue)}${input.feesStatusLabel ? ` (${input.feesStatusLabel})` : ''}.`,
    );
  }
  return lines.join('\n');
}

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

/** Genera el PDF del laudo y devuelve sus bytes. */
export async function generateLaudoPdf(input: GenerateLaudoPdfInput): Promise<Uint8Array> {
  const generatedAt = input.generatedAt ?? new Date();
  const title = input.draft ? 'LAUDO PERICIAL — BORRADOR' : 'LAUDO PERICIAL';
  const draftNotice =
    'BORRADOR — Documento no definitivo. Pendiente de revisión y aprobación del perito.';
  const finalNotice =
    'Laudo aprobado por el perito. La firma y la validez legal corresponden a las partes y al perito.';
  const body = composeLaudoText(input);

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const bodyLines = layoutBody(body, font);
  const headerHeight = input.draft ? 96 : 74;
  const footerHeight = 52;
  const firstPageCapacity = Math.floor(
    (PAGE_HEIGHT - MARGIN * 2 - headerHeight - footerHeight) / BODY_LEADING,
  );
  const pageCapacity = Math.floor((PAGE_HEIGHT - MARGIN * 2 - footerHeight) / BODY_LEADING);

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
  const footerText = `Generado el ${formatDateTime(generatedAt)}`;

  pages.forEach((lines, pageIndex) => {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let y = PAGE_HEIGHT - MARGIN;

    if (pageIndex === 0) {
      if (input.draft) {
        page.drawText('BORRADOR', { x: MARGIN, y, size: 10, font: boldFont, color: rgb(0.75, 0.15, 0.15) });
        y -= 20;
      }
      page.drawText(title, { x: MARGIN, y, size: 16, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      y -= 16;
      page.drawText(`Proceso ${input.caseNumber}`, {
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
    page.drawText(`Página ${pageIndex + 1} de ${totalPages} — ${footerText}`, {
      x: MARGIN,
      y: footerY,
      size: 9,
      font,
      color: rgb(0.45, 0.45, 0.45),
    });
    page.drawText(input.draft ? draftNotice : finalNotice, {
      x: MARGIN,
      y: footerY - 14,
      size: 8,
      font,
      color: input.draft ? rgb(0.75, 0.15, 0.15) : rgb(0.45, 0.45, 0.45),
    });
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
