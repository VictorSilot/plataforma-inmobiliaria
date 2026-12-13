import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import type { LaudoDraftSections } from '../types';

/**
 * Geração do laudo pericial em PDF com pdf-lib (Etapa 11).
 *
 * REGRA DE OURO: a aplicação NUNCA escreve conclusões técnicas por
 * se mesma. O PDF se compõe APENAS de:
 *   1. os dados do processo (número de processo, tribunal, partes,
 *      objeto, honorários tal como informados pelo usuário), e
 *   2. as seções redigidas pelo perito (`laudo_draft`) e as
 *      respostas aos quesitos que o perito escreveu.
 *
 * Se uma seção está vazia, o PDF diz explicitamente que está
 * pendente de redação pelo perito — nunca se preenche com texto
 * inventado. Enquanto o laudo não esteja aprovado (`draft === true`),
 * cada página leva a marca RASCUNHO e o aviso de que o documento
 * não é definitivo.
 *
 * NOTA DE ARQUITETURA (docs/arquitectura.md §9): a arquitetura
 * prefere gerar o PDF em uma Edge Function e não no navegador.
 * Ainda não existe infraestrutura de Edge Functions neste projeto,
 * portanto a Etapa 11 gera no cliente conforme o atribuído (mesmo
 * precedente que as Etapas 6–9); mover a geração ao servidor é
 * um pendente de endurecimento (Etapa 15).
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
  /** Seções redigidas pelo perito (podem estar vazias). */
  sections: LaudoDraftSections;
  /** true = rascunho (marca RASCUNHO em cada página). */
  draft: boolean;
  generatedAt?: Date;
}

const PENDING_SECTION = 'Pendente de redação pelo perito.';

function sectionText(value: string | undefined, pendingNote: string): string {
  const text = (value ?? '').trim();
  return text ? text : `${PENDING_SECTION} ${pendingNote}`;
}

/**
 * Compõe o corpo do laudo como texto simples (função pura, testada
 * em tests/features/pericias/laudo.test.ts). É a única fonte do
 * conteúdo do PDF: se um dado não está aqui, não aparece no PDF.
 */
export function composeLaudoText(input: GenerateLaudoPdfInput): string {
  const lines: string[] = [];
  const valueOrDash = (value: string | null | undefined) => value?.trim() || '—';

  lines.push('PROCESSO');
  lines.push(`Processo: ${input.caseNumber}`);
  lines.push(`Tribunal: ${valueOrDash(input.court)}`);
  lines.push(`Vara: ${valueOrDash(input.vara)}`);
  lines.push(`Comarca: ${valueOrDash(input.comarca)}`);
  lines.push(
    `Data de nomeação: ${input.appointmentDate ? formatDate(input.appointmentDate) : '—'}`,
  );
  lines.push(`Autor: ${valueOrDash(input.plaintiffName)}`);
  lines.push(`Réu: ${valueOrDash(input.defendantName)}`);
  lines.push(`Advogado(a) do autor: ${valueOrDash(input.plaintiffLawyerName)}`);
  lines.push(`Advogado(a) do réu: ${valueOrDash(input.defendantLawyerName)}`);
  lines.push(`Perito designado: ${valueOrDash(input.expertName)}`);
  lines.push('');
  lines.push('OBJETO DA PERÍCIA');
  lines.push(input.object);
  lines.push('');
  lines.push('INTRODUÇÃO');
  lines.push(sectionText(input.sections.introduccion, 'A introdução é redigida pelo perito.'));
  lines.push('');
  lines.push('METODOLOGIA');
  lines.push(sectionText(input.sections.metodologia, 'A metodologia é descrita pelo perito.'));
  lines.push('');
  lines.push('QUESITOS E RESPOSTAS');
  if (input.questions.length === 0) {
    lines.push('Não há quesitos registrados no processo.');
  } else {
    input.questions.forEach((q, index) => {
      lines.push(`${index + 1}. [${q.askedByLabel}] ${q.question}`);
      lines.push(`Resposta: ${q.answer?.trim() || 'Sem resposta registrada.'}`);
    });
  }
  lines.push('');
  lines.push('DILIGÊNCIAS REALIZADAS');
  if (input.diligences.length === 0) {
    lines.push('Não há diligências registradas no processo.');
  } else {
    input.diligences.forEach((d, index) => {
      const when = d.doneAt
        ? `realizada em ${formatDate(d.doneAt)}`
        : d.scheduledAt
          ? `agendada para ${formatDate(d.scheduledAt)}`
          : 'sem data';
      lines.push(
        `${index + 1}. ${d.typeLabel} — ${d.statusLabel} (${when}). ${d.description?.trim() || 'Sem descrição.'}`,
      );
    });
  }
  lines.push('');
  lines.push('CONCLUSÃO');
  lines.push(
    sectionText(
      input.sections.conclusion,
      'Este laudo não contém conclusões técnicas até que o perito as redija e aprove.',
    ),
  );
  lines.push('');
  lines.push('ESCLARECIMENTOS');
  lines.push(sectionText(input.sections.aclaraciones, 'Sem esclarecimentos registrados pelo perito.'));
  lines.push('');
  lines.push('HONORÁRIOS PERICIAIS');
  if (input.feesValue === null || input.feesValue === undefined) {
    lines.push('Honorários: não informados.');
  } else {
    lines.push(
      `Honorários: ${formatBRL(input.feesValue)}${input.feesStatusLabel ? ` (${input.feesStatusLabel})` : ''}.`,
    );
  }
  return lines.join('\n');
}

/** Largo A4 em pontos. */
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

/** Gera o PDF do laudo e retorna seus bytes. */
export async function generateLaudoPdf(input: GenerateLaudoPdfInput): Promise<Uint8Array> {
  const generatedAt = input.generatedAt ?? new Date();
  const title = input.draft ? 'LAUDO PERICIAL — RASCUNHO' : 'LAUDO PERICIAL';
  const draftNotice =
    'RASCUNHO — Documento não definitivo. Pendente de revisão e aprovação do perito.';
  const finalNotice =
    'Laudo aprovado pelo perito. A assinatura e a validade jurídica cabem às partes e ao perito.';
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
  const footerText = `Gerado em ${formatDateTime(generatedAt)}`;

  pages.forEach((lines, pageIndex) => {
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    let y = PAGE_HEIGHT - MARGIN;

    if (pageIndex === 0) {
      if (input.draft) {
        page.drawText('RASCUNHO', { x: MARGIN, y, size: 10, font: boldFont, color: rgb(0.75, 0.15, 0.15) });
        y -= 20;
      }
      page.drawText(title, { x: MARGIN, y, size: 16, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      y -= 16;
      page.drawText(`Processo ${input.caseNumber}`, {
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

/** Baixa alguns bytes de PDF no navegador com o nome indicado. */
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
