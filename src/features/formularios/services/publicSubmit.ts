import { z } from 'zod';
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Envio dos formulários públicos fixos por slug (§30–§37, complemento).
 *
 * CONTRATO COM A DB (migração 019, outro agente): os formulários
 * públicos sem login são identificados pelo slug, nunca por id nem
 * por token na URL:
 *
 *   - 'captacao-imoveis'           → captação de imóveis (§31)
 *   - 'pre-analise-financiamento'  → pré-análise de financiamento (§33)
 *
 *   supabase.rpc('get_public_form', { p_slug })
 *     → { slug, name, description, is_active } | null
 *       (null também quando allow_generic_link = false)
 *   supabase.rpc('submit_public_form',
 *     { p_slug, p_payload, p_honeypot, p_token })
 *     → { ok, submission_id?, error?, contact_id?, property_id?,
 *         capture_intake_id?, financing_preanalysis_id? }
 *   supabase.rpc('get_public_form_link', { p_token })
 *     → { slug, name, description, status, expires_at, is_active,
 *         recipient_name } | null
 *       (recipient_name só vem se o enlace está pendente vigente)
 *
 * ENLACES ÚNICOS POR CLIENTE: cada envio a um cliente gera um link
 * próprio /formularios/link/<token> (token opaco de 64 hex gerado
 * pela DB via create_form_link — services/formLinks.ts). O p_token
 * vincula a resposta àquele cliente/enlace, com rastreabilidade
 * (quem recebeu, gerado quando, concluído quando, estado
 * pendente/completado/expirado/revogado). O enlace genérico por slug
 * só existe quando allow_generic_link o permite (senão
 * get_public_form devolve null).
 *
 * A deduplicação, o rate-limit e a decisão sobre o honeypot são da
 * DB (função SECURITY DEFINER); aqui só validamos no cliente (Zod +
 * CPF com dígitos verificadores) para dar retorno imediato a quem
 * preenche. Nenhum dado sensível vai na URL (§36): o slug é o único
 * identificador público e as respostas só são lidas por usuários
 * autenticados (RLS).
 *
 * ADJUNTOS: o upload público seguro (bucket privado + política anon
 * restrita) ainda não está confirmado, então NÃO expomos nenhum
 * bucket. O campo de anexo valida tipo/tamanho no cliente e registra
 * apenas os metadados (nome, tamanho, mime) em `anexos` no payload;
 * a equipe solicita o arquivo depois, por canal autenticado. Quando
 * o upload existir, basta trocar `attachmentMetadata` pelo envio real
 * mantendo o mesmo formato de referência no payload.
 */

export const PUBLIC_FORM_SLUGS = {
  captacao: 'captacao-imoveis',
  preAnalise: 'pre-analise-financiamento',
} as const;

export type PublicFormSlug = (typeof PUBLIC_FORM_SLUGS)[keyof typeof PUBLIC_FORM_SLUGS];

/** Rota pública (sem login) de cada formulário fixo. */
export function publicSlugFormPath(slug: PublicFormSlug): string {
  return `/formularios/${slug}`;
}

/** Versão do aviso de privacidade aceito nos formulários (LGPD). */
export const LGPD_NOTICE_VERSION = '2026-12-14.v1';

export const LGPD_NOTICE_TEXT =
  'Autorizo a Mariel López Imóveis a tratar os dados informados neste formulário ' +
  'para avaliar minha solicitação e entrar em contato comigo, conforme a LGPD ' +
  '(Lei nº 13.709/2018). Posso pedir acesso, correção ou exclusão dos meus dados ' +
  'a qualquer momento pelos canais de atendimento da imobiliária.';

// ---------------------------------------------------------------------------
// CPF (dígitos verificadores)
// ---------------------------------------------------------------------------

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Valida um CPF pelos dois dígitos verificadores (algoritmo oficial).
 * Rejeita sequências repetidas (111.111.111-11 etc.), que passam na
 * conta mas não são CPFs reais.
 */
export function isValidCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length: number): number => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(cpf[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

/** Formata 11 dígitos como 000.000.000-00 (para exibição no admin). */
export function formatCpf(value: string): string {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11) return value;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

/** Zod: CPF obrigatório e válido. */
export const cpfSchema = z
  .string()
  .trim()
  .min(1, 'Informe o CPF.')
  .refine(isValidCpf, 'CPF inválido. Confira os números digitados.');

/** Zod: CPF opcional — vazio passa, preenchido precisa ser válido. */
export const optionalCpfSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || isValidCpf(v), 'CPF inválido. Confira os números digitados.');

/** Zod: telefone/WhatsApp brasileiro (10 ou 11 dígitos com DDD). */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Informe o WhatsApp.')
  .refine((v) => {
    const digits = onlyDigits(v);
    return digits.length === 10 || digits.length === 11;
  }, 'Informe um telefone válido com DDD (ex.: 67 99999-9999).');

export const optionalPhoneSchema = z
  .string()
  .trim()
  .refine((v) => {
    if (v === '') return true;
    const digits = onlyDigits(v);
    return digits.length === 10 || digits.length === 11;
  }, 'Informe um telefone válido com DDD (ex.: 67 99999-9999).');

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Informe o e-mail.')
  .email('Digite um e-mail válido.');

export const optionalEmailSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Digite um e-mail válido.');

/**
 * Converte um valor digitado em pt-BR ("1.234,56", "R$ 500.000",
 * "1234.56") para número. Retorna null quando vazio ou ilegível.
 */
export function parseMoneyBR(value: string | number | boolean | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[R$\s]/g, '');
  if (cleaned === '') return null;
  // pt-BR: "450.000" são milhares (ponto), "6500.50" é decimal.
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : /^\d{1,3}(\.\d{3})+$/.test(cleaned)
      ? cleaned.replace(/\./g, '')
      : cleaned;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

// ---------------------------------------------------------------------------
// Adjuntos opcionais (somente metadados — ver cabeçalho)
// ---------------------------------------------------------------------------

export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB por arquivo
export const ATTACHMENT_ACCEPTED_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export interface AttachmentMetadata {
  /** Campo do formulário ao qual o anexo se refere (ex.: 'fotos_imovel'). */
  campo: string;
  nome: string;
  tamanho_bytes: number;
  mime: string;
}

/** Erro de validação de um anexo, ou null quando o arquivo é aceito. */
export function attachmentError(file: { name: string; size: number; type: string }): string | null {
  if (!(ATTACHMENT_ACCEPTED_MIME as readonly string[]).includes(file.type)) {
    return `"${file.name}": tipo não aceito. Envie imagem (JPG, PNG ou WebP) ou PDF.`;
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return `"${file.name}": arquivo maior que 10 MB.`;
  }
  if (file.size === 0) {
    return `"${file.name}": arquivo vazio.`;
  }
  return null;
}

export function attachmentMetadata(campo: string, file: File): AttachmentMetadata {
  return { campo, nome: file.name, tamanho_bytes: file.size, mime: file.type };
}

// ---------------------------------------------------------------------------
// RPCs do contrato (§30–§37)
// ---------------------------------------------------------------------------

export interface PublicSlugFormInfo {
  slug: string;
  name: string;
  description: string | null;
  is_active: boolean;
  /** O enlace genérico por slug está permitido? Ausente = permitido. */
  allow_generic_link?: boolean;
}

const publicSlugFormInfoSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  is_active: z.boolean(),
  allow_generic_link: z.boolean().nullable().optional(),
});

/**
 * Consulta pública do formulário pelo slug. Retorna null quando o
 * formulário não existe ou não está publicado; a página mostra o
 * mesmo "indisponível" sem revelar o motivo.
 */
export async function getPublicSlugForm(slug: PublicFormSlug): Promise<PublicSlugFormInfo | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('get_public_form', { p_slug: slug });
  if (error) throw new Error(errorMessage(error));
  if (data === null || data === undefined) return null;
  const parsed = publicSlugFormInfoSchema.safeParse(data);
  if (!parsed.success) return null;
  return {
    slug: parsed.data.slug,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    is_active: parsed.data.is_active,
    allow_generic_link: parsed.data.allow_generic_link ?? undefined,
  };
}

export interface SubmitSlugFormResult {
  submissionId: string | null;
  contactId: string | null;
  propertyId: string | null;
  captureIntakeId: string | null;
  financingPreanalysisId: string | null;
}

const submitResultSchema = z.object({
  ok: z.boolean(),
  submission_id: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  contact_id: z.string().nullable().optional(),
  property_id: z.string().nullable().optional(),
  capture_intake_id: z.string().nullable().optional(),
  financing_preanalysis_id: z.string().nullable().optional(),
});

/** Mensagens pt-BR para os códigos de erro de submit_public_form. */
export const SUBMIT_ERROR_MESSAGES: Record<string, string> = {
  invalid_link: 'Este link não é válido. Peça um link novo à Mariel López Imóveis.',
  link_completed: 'Este formulário já foi enviado por este link.',
  link_revoked: 'Este link foi cancelado. Peça um link novo à Mariel López Imóveis.',
  link_expired: 'Este link expirou. Peça um link novo à Mariel López Imóveis.',
  link_required:
    'Este formulário só pode ser enviado pelo link pessoal. Peça o seu link à Mariel López Imóveis.',
  form_inactive: 'Este formulário está desativado no momento.',
  invalid_consent: 'É preciso aceitar o aviso de privacidade (LGPD) para enviar.',
  invalid_cpf: 'CPF inválido. Confira os números digitados.',
  rate_limited: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
};

export function submitErrorMessage(code: string | null | undefined): string {
  if (code && SUBMIT_ERROR_MESSAGES[code]) return SUBMIT_ERROR_MESSAGES[code];
  return code?.trim() || 'Não foi possível enviar. Revise e tente novamente.';
}

/**
 * Envia as respostas do formulário público. O honeypot vai sempre
 * (vazio para humanos; a DB decide o que fazer se vier preenchido).
 * Em erro, lança com mensagem legível e NADA é apagado no cliente:
 * a página conserva o rascunho e permite tentar de novo (§37).
 */
export async function submitPublicSlugForm(
  slug: PublicFormSlug,
  payload: Record<string, unknown>,
  honeypot: string,
  linkToken?: string | null,
): Promise<SubmitSlugFormResult> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('submit_public_form', {
    p_slug: slug,
    p_payload: payload,
    p_honeypot: honeypot,
    // Enlace único por cliente: vincula a resposta àquele enlace e
    // ao contato pré-vinculado. Null no enlace genérico por slug.
    p_token: linkToken ?? null,
  });
  if (error) throw new Error(errorMessage(error));
  const parsed = submitResultSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('Não foi possível confirmar o envio. Tente novamente.');
  }
  if (!parsed.data.ok) {
    throw new Error(submitErrorMessage(parsed.data.error));
  }
  return {
    submissionId: parsed.data.submission_id ?? null,
    contactId: parsed.data.contact_id ?? null,
    propertyId: parsed.data.property_id ?? null,
    captureIntakeId: parsed.data.capture_intake_id ?? null,
    financingPreanalysisId: parsed.data.financing_preanalysis_id ?? null,
  };
}

// ---------------------------------------------------------------------------
// Enlace único por cliente (/formularios/link/:token)
// ---------------------------------------------------------------------------

export type FormLinkStatus = 'pending' | 'completed' | 'expired' | 'revoked';

export interface PublicFormLinkInfo {
  slug: string;
  name: string;
  description: string | null;
  status: FormLinkStatus;
  expires_at: string | null;
  is_active: boolean;
  /** Nome de quem recebeu — só vem se pendente vigente (pré-preenche). */
  recipient_name: string | null;
}

const publicFormLinkInfoSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  status: z.string(),
  expires_at: z.string().nullable().optional(),
  is_active: z.boolean().nullable().optional(),
  recipient_name: z.string().nullable().optional(),
});

/** Normaliza estados vindos da DB (inglês ou português) para o tipo interno. */
export function normalizeFormLinkStatus(raw: string): FormLinkStatus {
  const value = raw.trim().toLowerCase();
  if (['completed', 'complete', 'submitted', 'concluido', 'concluído', 'completado'].includes(value)) {
    return 'completed';
  }
  if (['expired', 'expirado'].includes(value)) return 'expired';
  if (['revoked', 'revogado', 'cancelled', 'cancelado'].includes(value)) return 'revoked';
  return 'pending';
}

/**
 * Estado efetivo de um enlace: pendente com expires_at vencido conta
 * como expirado mesmo que a DB ainda não tenha atualizado a linha.
 */
export function effectiveFormLinkStatus(
  status: FormLinkStatus,
  expiresAt: string | null,
  now: Date = new Date(),
): FormLinkStatus {
  if (status === 'pending' && expiresAt && new Date(expiresAt).getTime() <= now.getTime()) {
    return 'expired';
  }
  return status;
}

export const FORM_LINK_STATUS_LABELS: Record<FormLinkStatus, string> = {
  pending: 'Pendente',
  completed: 'Concluído',
  expired: 'Expirado',
  revoked: 'Revogado',
};

/**
 * Consulta pública de um enlace único pelo token. Retorna null se o
 * token não existe; enlaces concluídos/expirados/revogados voltam
 * com seu estado (sem nenhum dado do cliente) para a página mostrar
 * a tela clara correspondente.
 */
export async function getPublicFormLink(token: string): Promise<PublicFormLinkInfo | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('get_public_form_link', { p_token: token });
  if (error) throw new Error(errorMessage(error));
  if (data === null || data === undefined) return null;
  const parsed = publicFormLinkInfoSchema.safeParse(data);
  if (!parsed.success) return null;
  return {
    slug: parsed.data.slug,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    status: effectiveFormLinkStatus(
      normalizeFormLinkStatus(parsed.data.status),
      parsed.data.expires_at ?? null,
    ),
    expires_at: parsed.data.expires_at ?? null,
    is_active: parsed.data.is_active ?? true,
    recipient_name: parsed.data.recipient_name ?? null,
  };
}

// ---------------------------------------------------------------------------
// Rascunho local (progresso guardado, §36/§37)
// ---------------------------------------------------------------------------

/**
 * O rascunho fica só no aparelho de quem preenche (localStorage) e
 * NUNCA guarda CPF/RG: esses campos são removidos antes de salvar e
 * precisam ser digitados de novo ao retomar. O rascunho é apagado
 * após o envio com sucesso e conservado quando o envio falha.
 */
export interface FormDraft<TValues> {
  values: TValues;
  step: number;
  savedAt: string;
}

export function draftStorageKey(slug: string): string {
  return `mariel:form-draft:${slug}:v1`;
}

/**
 * Âmbito do rascunho de um enlace único: cada cliente tem o seu
 * rascunho no aparelho, sem guardar o token (só um resumo curto
 * não reversível dele entra na chave).
 */
export function draftScopeForLink(slug: PublicFormSlug, token: string): string {
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) {
    hash = ((hash << 5) + hash + token.charCodeAt(i)) >>> 0;
  }
  return `${slug}:link:${hash.toString(16)}`;
}

export function saveDraft<TValues extends Record<string, unknown>>(
  slug: string,
  values: TValues,
  step: number,
  sensitiveKeys: string[],
): void {
  try {
    const safe: Record<string, unknown> = { ...values };
    for (const key of sensitiveKeys) delete safe[key];
    const draft: FormDraft<Record<string, unknown>> = {
      values: safe,
      step,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(draftStorageKey(slug), JSON.stringify(draft));
  } catch {
    // localStorage indisponível (modo privado etc.): o formulário
    // continua funcionando, só não guarda o progresso.
  }
}

export function loadDraft<TValues>(slug: string): FormDraft<TValues> | null {
  try {
    const raw = window.localStorage.getItem(draftStorageKey(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FormDraft<TValues>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.step !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraft(slug: string): void {
  try {
    window.localStorage.removeItem(draftStorageKey(slug));
  } catch {
    // Sem localStorage: nada a apagar.
  }
}
