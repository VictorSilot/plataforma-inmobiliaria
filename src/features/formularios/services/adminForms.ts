import type { PublicForm, SubmissionListItem } from '../types';
import { PUBLIC_FORM_SLUGS, publicSlugFormPath, type PublicFormSlug } from './publicSubmit';

/**
 * Administração de formulários (§30/§35): categorias, enlace público,
 * compartilhamento por WhatsApp e descarga de respostas (CSV/JSON).
 *
 * Categorias: Todos · Captação · Pré-análise · Compra · Locação ·
 * Avaliação · Regularização · Personalizados · Respostas ·
 * Arquivados. Uma categoria sem formulários mostra estado vazio
 * honesto na página — nada é simulado nem inventado.
 *
 * A categoria de um formulário é derivada, nesta ordem:
 *   1. `slug` fixo (captacao-imoveis / pre-analise-financiamento),
 *      quando a migração 019 o expõe na linha;
 *   2. `category` da linha, quando existir e for conhecida;
 *   3. o `type` da Etapa 16 (capture/owner → Captação, buyer →
 *      Compra, rental_candidate → Locação, valuation_request →
 *      Avaliação).
 * "Personalizados" são os formulários criados no construtor (sem
 * slug fixo). "Arquivados" são os inativos ou expirados — continuam
 * em "Todos" para poderem ser reativados. "Respostas" não lista
 * formulários: mostra os envios recebidos.
 */

export type FormCategory =
  | 'todos'
  | 'captacao'
  | 'pre-analise'
  | 'compra'
  | 'locacao'
  | 'avaliacao'
  | 'regularizacao'
  | 'personalizados'
  | 'respostas'
  | 'arquivados';

export const FORM_CATEGORIES: Array<{ key: FormCategory; label: string }> = [
  { key: 'todos', label: 'Todos' },
  { key: 'captacao', label: 'Captação' },
  { key: 'pre-analise', label: 'Pré-análise' },
  { key: 'compra', label: 'Compra' },
  { key: 'locacao', label: 'Locação' },
  { key: 'avaliacao', label: 'Avaliação' },
  { key: 'regularizacao', label: 'Regularização' },
  { key: 'personalizados', label: 'Personalizados' },
  { key: 'respostas', label: 'Respostas' },
  { key: 'arquivados', label: 'Arquivados' },
];

export function isFormCategory(value: string | null): value is FormCategory {
  return FORM_CATEGORIES.some((c) => c.key === value);
}

/** Formulários fixos por slug (§31/§33), sempre presentes no admin. */
export const SYSTEM_SLUG_FORMS: Array<{
  slug: PublicFormSlug;
  category: FormCategory;
  name: string;
  description: string;
}> = [
  {
    slug: PUBLIC_FORM_SLUGS.captacao,
    category: 'captacao',
    name: 'Captação de imóveis',
    description: 'Formulário público do proprietário (12 seções), sem login.',
  },
  {
    slug: PUBLIC_FORM_SLUGS.preAnalise,
    category: 'pre-analise',
    name: 'Pré-análise de financiamento',
    description: 'Formulário público de pré-análise (6 passos), sem login.',
  },
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Slug fixo de um formulário da lista, se for um dos dois do sistema. */
export function systemSlugOf(form: PublicForm): PublicFormSlug | null {
  if (form.slug === PUBLIC_FORM_SLUGS.captacao) return PUBLIC_FORM_SLUGS.captacao;
  if (form.slug === PUBLIC_FORM_SLUGS.preAnalise) return PUBLIC_FORM_SLUGS.preAnalise;
  // Sem coluna slug (antes da 019 ou linha antiga): reconhece pelo
  // tipo + título, sem inventar nada — só para ligar o cartão do
  // sistema à linha que permite ativar/desativar.
  const title = normalize(form.title);
  if (form.type === 'capture' && title.includes('capta')) return PUBLIC_FORM_SLUGS.captacao;
  if (
    (title.includes('pre-analise') || title.includes('pre analise')) &&
    title.includes('financiamento')
  ) {
    return PUBLIC_FORM_SLUGS.preAnalise;
  }
  return null;
}

const CATEGORY_BY_TYPE: Record<string, FormCategory> = {
  capture: 'captacao',
  owner: 'captacao',
  captacao_imoveis: 'captacao',
  pre_analise_financiamento: 'pre-analise',
  buyer: 'compra',
  rental_candidate: 'locacao',
  valuation_request: 'avaliacao',
};

export function categoryOfForm(form: PublicForm): FormCategory {
  const slug = systemSlugOf(form);
  if (slug === PUBLIC_FORM_SLUGS.captacao) return 'captacao';
  if (slug === PUBLIC_FORM_SLUGS.preAnalise) return 'pre-analise';
  // Valores da DB (019): preanalise/personalizado → categorias da UI.
  const dbCategory: Record<string, FormCategory> = {
    captacao: 'captacao',
    preanalise: 'pre-analise',
    compra: 'compra',
    locacao: 'locacao',
    avaliacao: 'avaliacao',
    regularizacao: 'regularizacao',
    personalizado: 'personalizados',
  };
  if (form.category && dbCategory[form.category]) return dbCategory[form.category];
  if (form.category && isFormCategory(form.category) && form.category !== 'todos') {
    return form.category;
  }
  return CATEGORY_BY_TYPE[form.type] ?? 'personalizados';
}

export function isArchivedForm(form: PublicForm, now: Date = new Date()): boolean {
  if (!form.is_active) return true;
  if (form.status === 'expired') return true;
  return Boolean(form.expires_at && new Date(form.expires_at).getTime() <= now.getTime());
}

export function formMatchesCategory(form: PublicForm, category: FormCategory): boolean {
  switch (category) {
    case 'todos':
    case 'respostas':
      return true;
    case 'arquivados':
      return isArchivedForm(form);
    case 'personalizados':
      return systemSlugOf(form) === null;
    default:
      return categoryOfForm(form) === category;
  }
}

/**
 * Enlace público de um formulário: os fixos usam o slug
 * (/formularios/captacao-imoveis); os do construtor, o token seguro
 * da Etapa 16. Nenhum dado sensível vai na URL (§36).
 */
export function publicLinkPath(form: PublicForm): string {
  const slug = systemSlugOf(form);
  if (slug) return publicSlugFormPath(slug);
  return `/formularios/${form.secure_token}`;
}

export function whatsAppShareLinkForForm(name: string, url: string): string {
  const text = `Olá! Preencha o formulário "${name}" da Mariel López Imóveis: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------------------
// Descarga de respostas (CSV / JSON)
// ---------------------------------------------------------------------------

/** Achata um payload aninhado em chaves com ponto (proprietario.nome). */
export function flattenPayload(
  payload: Record<string, unknown>,
  prefix = '',
): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    const flatKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(flat, flattenPayload(value as Record<string, unknown>, flatKey));
    } else if (Array.isArray(value)) {
      flat[flatKey] = value
        .map((item) =>
          item !== null && typeof item === 'object'
            ? JSON.stringify(item)
            : String(item ?? ''),
        )
        .join(' | ');
    } else if (value === null || value === undefined) {
      flat[flatKey] = '';
    } else if (typeof value === 'boolean') {
      flat[flatKey] = value ? 'sim' : 'não';
    } else {
      flat[flatKey] = String(value);
    }
  }
  return flat;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * CSV das respostas (separador ;, BOM para o Excel pt-BR abrir os
 * acentos). Colunas fixas de controle + todas as chaves dos payloads.
 * Só deve ser gerado a partir de dados já lidos com sessão (RLS):
 * respostas nunca são públicas (§36).
 */
export function submissionsToCsv(items: SubmissionListItem[]): string {
  const rows = items.map((item) => ({
    base: {
      id: item.submission.id,
      formulario: item.form_title,
      tipo: item.form_type,
      estado: item.submission.status,
      recebido_em: item.submission.created_at,
      contato_crm: item.submission.contact_id ?? '',
    },
    flat: flattenPayload(item.submission.payload),
  }));
  const payloadKeys = [...new Set(rows.flatMap((row) => Object.keys(row.flat)))].sort();
  const headers = ['id', 'formulario', 'tipo', 'estado', 'recebido_em', 'contato_crm', ...payloadKeys];
  const lines = [headers.map(csvCell).join(';')];
  for (const row of rows) {
    const values = headers.map((header) =>
      header in row.base
        ? row.base[header as keyof typeof row.base]
        : (row.flat[header] ?? ''),
    );
    lines.push(values.map(csvCell).join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`; // BOM p/ Excel pt-BR
}

export function submissionsToJson(items: SubmissionListItem[]): string {
  return JSON.stringify(
    items.map((item) => ({
      id: item.submission.id,
      formulario: item.form_title,
      tipo: item.form_type,
      estado: item.submission.status,
      recebido_em: item.submission.created_at,
      atualizado_em: item.submission.updated_at,
      contato_crm: item.submission.contact_id,
      respostas: item.submission.payload,
    })),
    null,
    2,
  );
}

/** Dispara a descarga de um texto como arquivo no navegador. */
export function downloadTextFile(fileName: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function exportFileName(kind: 'csv' | 'json', now: Date = new Date()): string {
  const stamp = now.toISOString().slice(0, 10);
  return `respostas-formularios-${stamp}.${kind}`;
}
