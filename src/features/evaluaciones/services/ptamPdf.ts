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
 * Geração do PTAM em PDF com pdf-lib (Etapa 10).
 *
 * O PDF é composto no cliente a partir dos dados reais do
 * sistema (services/ptam.ts). Usa a fonte padrão Helvetica
 * (WinAnsi): cobre os acentos do espanhol e do português. Sem
 * renderizador externo nem serviço de terceiros.
 *
 * RASCUNHO vs FINAL: se a avaliação não tem aprovação registrada
 * (approved_at NULL), o PDF leva "RASCUNHO — PENDENTE DE
 * APROVAÇÃO" na primeira página e uma nota de rodapé em cada página:
 * nunca se apresenta como PTAM final. Se está aprovada, mostra
 * "PTAM APROVADO" com o nome do aprovador e a data. A IA nunca
 * aprova: a aprovação só um humano a registra na aplicação.
 *
 * NOTA DE ARQUITETURA (docs/arquitectura.md §9): a arquitetura
 * prefere gerar o PDF em uma Edge Function e não no navegador.
 * Ainda não existe infraestrutura de Edge Functions neste projeto,
 * por isso a Etapa 10 gera no cliente conforme o atribuído; mover a
 * geração ao servidor é um pendente de endurecimento (Etapa 15).
 * O PTAM gerado ainda não é enviado ao Storage (pdf_storage_path fica
 * NULL); o arquivo é arquivado com o endurecimento da Etapa 15,
 * como nas etapas 6–9.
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

/** Constrói as seções de texto do PTAM a partir dos dados reais. */
export function buildPtamSections(data: PtamData): Section[] {
  const { valuation: v } = data;
  const sections: Section[] = [];

  sections.push({
    title: 'Dados da avaliação',
    lines: [
      `Solicitante: ${v.requester_name}`,
      `Finalidade: ${VALUATION_PURPOSE_LABELS[v.purpose]}`,
      `Método: ${VALUATION_METHOD_LABELS[v.method]}`,
      `Data de solicitação: ${formatDate(v.requested_at)}`,
      v.market_data.indice_referencia
        ? `Índice de referência: ${v.market_data.indice_referencia}`
        : '',
      v.market_data.fuente_datos_mercado
        ? `Fonte dos dados de mercado: ${v.market_data.fuente_datos_mercado}`
        : '',
    ].filter(Boolean),
  });

  sections.push({
    title: 'Imóvel avaliado',
    lines: [
      v.property_title ? `${v.property_code ?? ''} — ${v.property_title}`.trim() : 'Imóvel sem vínculo',
      `Endereço: ${v.property_address}`,
      v.property_type ? `Tipo: ${VALUATION_PROPERTY_TYPE_LABELS[v.property_type]}` : '',
      v.property_condition
        ? `Estado de conservação: ${VALUATION_PROPERTY_CONDITION_LABELS[v.property_condition]}`
        : '',
      `Área total: ${formatArea(v.property_total_area_m2)}  ·  Área construída: ${formatArea(v.property_built_area_m2)}`,
      v.property_bedrooms !== null ? `Quartos: ${v.property_bedrooms}` : '',
      data.photos.length > 0
        ? `Fotos registradas do imóvel: ${data.photos.length} (ver ficha do imóvel na plataforma).`
        : 'Fotos registradas do imóvel: nenhuma.',
    ].filter(Boolean),
  });

  sections.push({
    title: 'Avaliador',
    lines: [
      v.appraiser_name ? `Avaliador: ${v.appraiser_name}` : 'Avaliador: não atribuído',
      v.appraiser_creci ? `CRECI: ${v.appraiser_creci}` : '',
    ].filter(Boolean),
  });

  if (data.rows.length === 0) {
    sections.push({
      title: 'Comparáveis',
      lines: ['Sem comparáveis vinculados ainda. Sem comparáveis não há cálculo nem valor estimado.'],
    });
  } else {
    const comparableLines: string[] = [];
    data.rows.forEach((row, index) => {
      const c = row.comparable;
      comparableLines.push(
        `Comparável ${index + 1} — ${c.address_neighborhood ?? 'Bairro não informado'} · ${c.address_city ?? ''}`.trim(),
        `  Fonte: ${COMPARABLE_SOURCE_LABELS[c.source]}${c.source_url ? ` — ${c.source_url}` : ''}`,
        `  Tipo: ${c.type ? VALUATION_PROPERTY_TYPE_LABELS[c.type] : '—'}  ·  Área total: ${formatArea(c.total_area_m2)}  ·  Quartos: ${c.bedrooms ?? '—'}  ·  Estado: ${c.condition ? VALUATION_PROPERTY_CONDITION_LABELS[c.condition] : '—'}`,
        `  Valor: ${formatMoney(c.value)}${c.value_per_m2 !== null ? `  (${formatMoney(c.value_per_m2)}/m²)` : ''}  ·  Data do dado: ${formatDate(c.reference_date)}`,
        c.notes ? `  Notas: ${c.notes}` : '',
      );
    });
    sections.push({ title: 'Comparáveis (com fonte)', lines: comparableLines.filter(Boolean) });
  }

  const memoryLines: string[] = [];
  if (data.rows.length === 0 || data.totalAdjusted === null) {
    memoryLines.push('Sem memória de cálculo salva ainda.');
  } else {
    data.rows.forEach((row, index) => {
      const c = row.comparable;
      memoryLines.push(
        `Comparável ${index + 1}: valor ${formatMoney(c.value)} + ajuste ${formatMoney(row.adjustmentAmount ?? 0)} = ajustado ${formatMoney(row.adjustedValue)}`,
        row.item ? `  ${row.item.description}` : '',
      );
    });
    memoryLines.push(
      `Soma de valores ajustados: ${formatMoney(data.totalAdjusted)}`,
      `Valor estimado (média de ${data.rows.length} comparáveis ajustados): ${formatMoney(data.averageAdjusted)}`,
    );
  }
  sections.push({ title: 'Memória de cálculo', lines: memoryLines.filter(Boolean) });

  sections.push({
    title: 'Valor concluído',
    lines: [
      `Valor concluído: ${data.conclusionFormatted}`,
      v.conclusion_notes ? `Fundamentação: ${v.conclusion_notes}` : '',
      data.isApproved
        ? `Aprovado por: ${v.approved_by_name ?? '—'} em ${formatDateTime(v.approved_at)}`
        : 'Sem aprovação registrada: este documento é um RASCUNHO e não é um PTAM final.',
    ].filter(Boolean),
  });

  return sections;
}

/** Gera o PDF do PTAM e retorna seus bytes. */
export async function generatePtamPdf(data: PtamData, generatedAt: Date = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const sections = buildPtamSections(data);
  const { valuation: v } = data;

  // Aplana as seções em linhas com seu altura, para paginar.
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

  // Altura que ocupa cada linha depois da quebra de linha (pode ser mais de uma
  // linha física). A paginação se simula com posições Y reais:
  // uma página nova começa quando a próxima linha não cabe antes do
  // rodapé. Assim o conteúdo nunca sai da página.
  const footerHeight = 52;
  const contentBottom = MARGIN + footerHeight;
  // Altura real do cabeçalho da primeira página (soma dos
  // quebras de linha do desenho abaixo): aprovado 106, rascunho 122.
  const headerHeight = data.isApproved ? 106 : 122;
  const firstPageTop = PAGE_HEIGHT - MARGIN - headerHeight;
  const otherPageTop = PAGE_HEIGHT - MARGIN;

  function lineHeight(line: FlatLine): number {
    const wrapped = wrapParagraph(line.text, line.bold ? boldFont : font, line.size, CONTENT_WIDTH);
    return line.gapBefore + Math.max(1, wrapped.length) * line.leading;
  }

  // Simulação: distribui as linhas em páginas.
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
  const footerText = `Gerado em ${formatDateTime(generatedAt)}`;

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
      page.drawText(v.property_title ?? 'Avaliação imobiliária', {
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
        page.drawText('PTAM APROVADO', { x: MARGIN, y: drawY, size: 13, font: boldFont, color: GREEN });
        drawY -= 16;
        page.drawText(
          `Aprovado por ${v.approved_by_name ?? '—'} em ${formatDateTime(v.approved_at)}`,
          { x: MARGIN, y: drawY, size: 10, font, color: DARK },
        );
        drawY -= 8;
      } else {
        page.drawText('RASCUNHO — PENDENTE DE APROVAÇÃO', {
          x: MARGIN,
          y: drawY,
          size: 13,
          font: boldFont,
          color: RED,
        });
        drawY -= 16;
        page.drawText('Este documento é um rascunho e não é um PTAM final.', {
          x: MARGIN,
          y: drawY,
          size: 10,
          font,
          color: RED,
        });
        drawY -= 16;
        page.drawText('Só é final quando um profissional qualificado o aprova na plataforma.', {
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
          ? 'Documento gerado pela Plataforma Imobiliária com os dados reais do sistema.'
          : 'RASCUNHO: documento não final. A aprovação e a validade correspondem ao profissional responsável.',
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
