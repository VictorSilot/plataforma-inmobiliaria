import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { formatDateTime } from '@/lib/utils';
import type { TemplateLanguage } from '../types';
import logoMariel from '@/assets/logo-mariel-dorado.jpg';

/**
 * Geração de PDF do documento de contrato com pdf-lib (Etapa 6).
 *
 * O PDF é composto no cliente a partir do texto já preenchido (os
 * marcadores {{campo}} são substituídos antes, em services/variables.ts).
 * Usa a fonte padrão Helvetica (WinAnsi): cobre os acentos do
 * espanhol e do português. Sem renderizador externo nem serviço de
 * terceiros.
 *
 * NOTA DE ARQUITETURA (docs/arquitectura.md §9): a arquitetura
 * prefere gerar o PDF em uma Edge Function, e não no navegador.
 * Ainda não existe infraestrutura de Edge Functions neste projeto,
 * então a Etapa 6 gera no cliente conforme o atribuído; mover a
 * geração para o servidor é uma pendência de endurecimento (Etapa 15).
 */

export interface GenerateContractPdfInput {
  /** Título do contrato (ex.: "Contrato de locação — APT-9001"). */
  title: string;
  /** Nome do modelo de origem. */
  templateName: string;
  /** Idioma do documento (campo `language` do modelo). */
  language: TemplateLanguage;
  /** Texto já preenchido do contrato. */
  body: string;
  /** Número de versão do documento. */
  version: number;
  /** Data de geração (por padrão, agora). */
  generatedAt?: Date;
  /** Linha institucional do rodapé (empresa · CRECI · contato). */
  footerLine?: string;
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

/** Largura A4 em pontos. */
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
    // Palavra mais longa que a linha: é cortada por caracteres.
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

/** Divide o corpo em linhas com sua altura, respeitando parágrafos e quebras. */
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

/** Gera o PDF do contrato e retorna seus bytes. */
export async function generateContractPdf(input: GenerateContractPdfInput): Promise<Uint8Array> {
  const labels = PDF_LABELS[input.language];
  const generatedAt = input.generatedAt ?? new Date();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  let logo = null;
  try { logo = await doc.embedJpg(await (await fetch(logoMariel)).arrayBuffer()); } catch { logo = null; }

  const bodyLines = layoutBody(input.body, font);
  const headerHeight = 150;
  const footerHeight = 36;
  const firstPageCapacity = Math.floor((PAGE_HEIGHT - MARGIN * 2 - headerHeight - footerHeight) / BODY_LEADING);
  const pageCapacity = Math.floor((PAGE_HEIGHT - MARGIN * 2 - footerHeight) / BODY_LEADING);

  // Paginação: primeira página com cabeçalho, demais sem ele.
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
      // Cabeçalho premium: faixa azul-marinho com logo dourado (Etapa 21).
      const navy = rgb(0.078, 0.122, 0.22);
      const gold = rgb(0.83, 0.65, 0.16);
      page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 108, width: PAGE_WIDTH, height: 108, color: navy });
      page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 112, width: PAGE_WIDTH, height: 4, color: gold });
      if (logo) {
        const scale = Math.min(190 / logo.width, 84 / logo.height);
        page.drawImage(logo, {
          x: MARGIN, y: PAGE_HEIGHT - 96,
          width: logo.width * scale, height: logo.height * scale,
        });
      }
      page.drawText(labels.contract.toUpperCase(), {
        x: PAGE_WIDTH - MARGIN - 160, y: PAGE_HEIGHT - 52, size: 10, font: boldFont, color: gold,
      });
      page.drawText(`${labels.template}: ${input.templateName} · ${labels.version} ${input.version}`, {
        x: PAGE_WIDTH - MARGIN - 160, y: PAGE_HEIGHT - 70, size: 8.5, font, color: rgb(0.85, 0.87, 0.92),
      });
      y = PAGE_HEIGHT - 148;
      const titleLines = wrapParagraph(input.title, boldFont, 16, CONTENT_WIDTH);
      for (const line of titleLines) {
        page.drawText(line, { x: MARGIN, y, size: 16, font: boldFont, color: navy });
        y -= 20;
      }
      page.drawLine({
        start: { x: MARGIN, y: y + 6 }, end: { x: MARGIN + 72, y: y + 6 },
        thickness: 2.5, color: gold,
      });
      y -= 14;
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
    if (input.footerLine) {
      page.drawText(input.footerLine, {
        x: MARGIN, y: footerY - 14, size: 8, font: boldFont, color: rgb(0.078, 0.122, 0.22),
      });
    }
    if (pageIndex === totalPages - 1) {
      page.drawText(labels.notice, {
        x: MARGIN,
        y: footerY - 26,
        size: 8,
        font,
        color: rgb(0.45, 0.45, 0.45),
      });
    }
  });

  return doc.save();
}

/** Baixa bytes de PDF no navegador com o nome indicado. */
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
