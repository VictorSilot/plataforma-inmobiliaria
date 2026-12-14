import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { FormStatus, FormType, PublicForm } from '../types';
import { formFieldDefinitionSchema, publicFormSchema, type PublicFormFormValues } from './schemas';

/**
 * Serviço de administração de formulários (Etapa 16, com sessão).
 *
 * Tudo passa por RLS: as consultas só veem formulários da empresa
 * do usuário. O token público é gerado no cliente
 * (crypto.randomUUID()) e nunca é o id da linha (modelo §16.1).
 * Desativar um formulário (is_active = false) o retira do público
 * imediatamente: a política `public_forms_public_read` e o serviço
 * público não o retornam mais.
 */

const FORM_SELECT =
  'id, company_id, type, title, description, secure_token, property_id, contact_id, expires_at, status, is_active, fields_schema, created_by, created_at, updated_at';

/**
 * Select estendido com slug/category dos formulários fixos (§30–§33).
 * Se a migração 019 ainda não tiver sido aplicada (coluna
 * inexistente), a consulta cai para FORM_SELECT: o admin continua
 * funcionando e os formulários por slug são reconhecidos pelo
 * tipo+título (services/adminForms.ts).
 */
const FORM_SELECT_EXTENDED = `${FORM_SELECT}, slug, category, allow_generic_link`;

function isMissingColumnError(error: { message?: string } | null): boolean {
  const message = error?.message ?? '';
  return /column|slug|category|schema cache/i.test(message);
}

export interface FormFilters {
  type?: FormType | '';
  isActive?: boolean | '';
}

export function parseFieldsSchema(value: unknown): PublicForm['fields_schema'] {
  if (!Array.isArray(value)) return [];
  const parsed = value.map((item) => formFieldDefinitionSchema.safeParse(item));
  if (parsed.some((p) => !p.success)) return [];
  return parsed.map((p) => (p as { data: PublicForm['fields_schema'][number] }).data);
}

function toPublicForm(row: Record<string, unknown>): PublicForm {
  return {
    ...(row as unknown as PublicForm),
    fields_schema: parseFieldsSchema((row as { fields_schema?: unknown }).fields_schema),
  };
}

export async function listPublicForms(
  companyId: string,
  filters: FormFilters = {},
): Promise<PublicForm[]> {
  const supabase = requireSupabase();
  const run = (select: string) => {
    let query = supabase
      .from('public_forms')
      .select(select)
      .eq('company_id', companyId)
      .order('created_at', { ascending: false });
    if (filters.type) query = query.eq('type', filters.type);
    if (filters.isActive !== '' && filters.isActive !== undefined) {
      query = query.eq('is_active', filters.isActive);
    }
    return query;
  };
  let { data, error } = await run(FORM_SELECT_EXTENDED);
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await run(FORM_SELECT));
  }
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(toPublicForm);
}

export async function getPublicForm(companyId: string, formId: string): Promise<PublicForm> {
  const supabase = requireSupabase();
  const run = (select: string) =>
    supabase
      .from('public_forms')
      .select(select)
      .eq('company_id', companyId)
      .eq('id', formId)
      .single();
  let { data, error } = await run(FORM_SELECT_EXTENDED);
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await run(FORM_SELECT));
  }
  if (error) throw new Error(errorMessage(error));
  return toPublicForm(data as unknown as Record<string, unknown>);
}

export async function createPublicForm(
  companyId: string,
  userId: string | null,
  input: PublicFormFormValues,
): Promise<PublicForm> {
  const parsed = publicFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Revise o formulário.');
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .insert({
      company_id: companyId,
      type: parsed.data.type,
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() || null,
      secure_token: crypto.randomUUID(),
      property_id: null,
      contact_id: null,
      expires_at: parsed.data.expires_at || null,
      status: 'open' satisfies FormStatus,
      is_active: parsed.data.is_active,
      fields_schema: parsed.data.fields_schema,
      created_by: userId,
    })
    .select(FORM_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPublicForm(data as Record<string, unknown>);
}

export async function updatePublicForm(
  companyId: string,
  formId: string,
  input: PublicFormFormValues,
): Promise<PublicForm> {
  const parsed = publicFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Revise o formulário.');
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .update({
      type: parsed.data.type,
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() || null,
      expires_at: parsed.data.expires_at || null,
      is_active: parsed.data.is_active,
      fields_schema: parsed.data.fields_schema,
    })
    .eq('company_id', companyId)
    .eq('id', formId)
    .select(FORM_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPublicForm(data as Record<string, unknown>);
}

/** Ativa ou desativa um formulário (publica ou retira do público). */
export async function setFormActive(
  companyId: string,
  formId: string,
  isActive: boolean,
): Promise<PublicForm> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .update({ is_active: isActive })
    .eq('company_id', companyId)
    .eq('id', formId)
    .select(FORM_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPublicForm(data as Record<string, unknown>);
}
