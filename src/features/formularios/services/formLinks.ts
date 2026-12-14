import { z } from 'zod';
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  effectiveFormLinkStatus,
  normalizeFormLinkStatus,
  onlyDigits,
  type FormLinkStatus,
  type PublicFormSlug,
} from './publicSubmit';

/**
 * Enlaces únicos por cliente (§30–§37) — CONTRATO DB FINAL (019).
 *
 * Cada vez que um formulário é enviado a um cliente, gera-se um link
 * único e específico (/formularios/link/<token>), diferente a cada
 * vez, para WhatsApp ou e-mail, pré-vinculável a um contato do CRM.
 * Ao ser concluído, a resposta fica vinculada àquele cliente e
 * àquele enlace, com rastreabilidade (quem recebeu, gerado quando,
 * concluído quando, estado pendente/completado/expirado/revogado).
 *
 * A criação é SOMENTE pela RPC autenticada create_form_link (a DB
 * gera o token de 64 hex e guarda o hash; authenticated não insere
 * direto em form_links). O token em claro volta uma única vez, na
 * resposta da RPC, para copiar/compartilhar na hora; depois não é
 * recuperável — para reenviar, gera-se um novo (reenvio controlado)
 * e revoga-se o anterior com revoke_form_link. A lista é SELECT
 * autenticado em form_links (RLS da empresa).
 */

export interface FormLink {
  id: string;
  form_slug: string;
  contact_id: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_whatsapp: string | null;
  expires_at: string | null;
  status: FormLinkStatus;
  created_at: string;
  completed_at: string | null;
  submission_id: string | null;
}

export function formLinkPath(token: string): string {
  return `/formularios/link/${token}`;
}

/** Expiração configurável: padrão 7 dias, máximo 90 (regra da DB). */
export function clampExpiresDays(days: number | undefined): number {
  if (!days || Number.isNaN(days)) return 7;
  return Math.min(90, Math.max(1, Math.floor(days)));
}

export interface CreateFormLinkInput {
  slug: PublicFormSlug;
  contactId?: string | null;
  recipientName?: string | null;
  recipientEmail?: string | null;
  recipientWhatsapp?: string | null;
  /** Validade em dias (padrão 7, máximo 90). */
  expiresInDays?: number;
}

export interface CreatedFormLink {
  link: FormLink;
  /** Token em claro (64 hex) — mostrar/copiar agora; não recuperável depois. */
  token: string;
  path: string;
}

const createFormLinkResultSchema = z.object({
  form_link_id: z.string(),
  token: z.string().min(1),
  slug: z.string(),
  status: z.string(),
  expires_at: z.string().nullable().optional(),
  contact_id: z.string().nullable().optional(),
});

/**
 * Gera um enlace único para um cliente via RPC create_form_link.
 * Cada chamada cria um token novo (nunca reutiliza).
 */
export async function createFormLink(
  _companyId: string,
  _userId: string | null,
  input: CreateFormLinkInput,
): Promise<CreatedFormLink> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('create_form_link', {
    p_slug: input.slug,
    p_contact_id: input.contactId ?? null,
    p_recipient_name: input.recipientName?.trim() || null,
    p_recipient_email: input.recipientEmail?.trim() || null,
    p_recipient_whatsapp: input.recipientWhatsapp?.trim() || null,
    p_expires_days: clampExpiresDays(input.expiresInDays),
  });
  if (error) throw new Error(errorMessage(error));
  const parsed = createFormLinkResultSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('Não foi possível confirmar a geração do link. Tente novamente.');
  }
  const link: FormLink = {
    id: parsed.data.form_link_id,
    form_slug: parsed.data.slug,
    contact_id: parsed.data.contact_id ?? input.contactId ?? null,
    recipient_name: input.recipientName?.trim() || null,
    recipient_email: input.recipientEmail?.trim() || null,
    recipient_whatsapp: input.recipientWhatsapp?.trim() || null,
    expires_at: parsed.data.expires_at ?? null,
    status: normalizeFormLinkStatus(parsed.data.status),
    created_at: new Date().toISOString(),
    completed_at: null,
    submission_id: null,
  };
  return { link, token: parsed.data.token, path: formLinkPath(parsed.data.token) };
}

/** Normaliza uma linha de form_links (status em português na DB). */
export function toFormLink(row: Record<string, unknown>): FormLink {
  const text = (key: string): string | null =>
    typeof row[key] === 'string' && row[key] !== '' ? (row[key] as string) : null;
  const status = effectiveFormLinkStatus(
    normalizeFormLinkStatus(text('status') ?? 'pendente'),
    text('expires_at'),
  );
  return {
    id: text('id') ?? text('form_link_id') ?? '',
    form_slug: text('form_slug') ?? text('slug') ?? '',
    contact_id: text('contact_id'),
    recipient_name: text('recipient_name'),
    recipient_email: text('recipient_email'),
    recipient_whatsapp: text('recipient_whatsapp'),
    expires_at: text('expires_at'),
    status,
    created_at: text('created_at') ?? '',
    completed_at: text('completed_at'),
    submission_id: text('submission_id'),
  };
}

/**
 * Enlaces gerados da empresa (SELECT autenticado, RLS). A tabela
 * guarda form_id (não o slug): o slug vem de public_forms. Nunca
 * selecionamos token_hash.
 */
const FORM_LINK_COLUMNS =
  'id, company_id, form_id, contact_id, recipient_name, recipient_email, recipient_whatsapp, status, expires_at, created_at, completed_at, submission_id';

export async function listFormLinks(
  companyId: string,
  slug?: PublicFormSlug,
): Promise<FormLink[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('form_links')
    .select(FORM_LINK_COLUMNS)
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  if (rows.length === 0) return [];

  const formIds = [
    ...new Set(rows.map((row) => row.form_id).filter((id): id is string => typeof id === 'string')),
  ];
  const slugByFormId = new Map<string, string>();
  if (formIds.length > 0) {
    const { data: formRows, error: formsError } = await supabase
      .from('public_forms')
      .select('id, slug')
      .eq('company_id', companyId)
      .in('id', formIds);
    if (formsError) throw new Error(errorMessage(formsError));
    for (const form of (formRows ?? []) as Array<{ id: string; slug: string | null }>) {
      if (form.slug) slugByFormId.set(form.id, form.slug);
    }
  }
  const links = rows.map((row) =>
    toFormLink({
      ...row,
      form_slug:
        typeof row.form_id === 'string' ? (slugByFormId.get(row.form_id) ?? '') : '',
    }),
  );
  return slug ? links.filter((link) => link.form_slug === slug) : links;
}

/** Revoga um enlace pendente via RPC: o link deixa de funcionar na hora. */
export async function revokeFormLink(_companyId: string, linkId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('revoke_form_link', { p_form_link_id: linkId });
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Compartilhar o enlace (WhatsApp / e-mail)
// ---------------------------------------------------------------------------

export function formLinkMessage(formName: string, url: string, recipientName?: string | null): string {
  const greeting = recipientName?.trim() ? `Olá, ${recipientName.trim()}! ` : 'Olá! ';
  return (
    `${greeting}Preencha o formulário "${formName}" da Mariel López Imóveis ` +
    `neste link pessoal: ${url}`
  );
}

/** wa.me direto para o WhatsApp do cliente, ou compartilhamento genérico. */
export function formLinkWhatsAppUrl(
  formName: string,
  url: string,
  recipientName?: string | null,
  recipientWhatsapp?: string | null,
): string {
  const text = encodeURIComponent(formLinkMessage(formName, url, recipientName));
  const digits = recipientWhatsapp ? onlyDigits(recipientWhatsapp) : '';
  if (digits.length === 10 || digits.length === 11) {
    return `https://wa.me/55${digits}?text=${text}`;
  }
  if (digits.length > 11) return `https://wa.me/${digits}?text=${text}`;
  return `https://wa.me/?text=${text}`;
}

export function formLinkMailtoUrl(
  formName: string,
  url: string,
  recipientName?: string | null,
  recipientEmail?: string | null,
): string {
  const subject = encodeURIComponent(`Formulário ${formName} — Mariel López Imóveis`);
  const body = encodeURIComponent(formLinkMessage(formName, url, recipientName));
  return `mailto:${recipientEmail?.trim() ?? ''}?subject=${subject}&body=${body}`;
}
