import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { FormStatus, FormType, PublicForm } from '../types';
import { formFieldDefinitionSchema, publicFormSchema, type PublicFormFormValues } from './schemas';

/**
 * Servicio de administración de formularios (Etapa 16, con sesión).
 *
 * Todo pasa por RLS: las consultas solo ven formularios de la empresa
 * del usuario. El token público se genera en el cliente
 * (crypto.randomUUID()) y nunca es el id de la fila (modelo §16.1).
 * Desactivar un formulario (is_active = false) lo retira del público
 * de inmediato: la política `public_forms_public_read` y el servicio
 * público ya no lo devuelven.
 */

const FORM_SELECT =
  'id, company_id, type, title, description, secure_token, property_id, contact_id, expires_at, status, is_active, fields_schema, created_by, created_at, updated_at';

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
  let query = supabase
    .from('public_forms')
    .select(FORM_SELECT)
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.type) query = query.eq('type', filters.type);
  if (filters.isActive !== '' && filters.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive);
  }
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Record<string, unknown>[]).map(toPublicForm);
}

export async function getPublicForm(companyId: string, formId: string): Promise<PublicForm> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .select(FORM_SELECT)
    .eq('company_id', companyId)
    .eq('id', formId)
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPublicForm(data as Record<string, unknown>);
}

export async function createPublicForm(
  companyId: string,
  userId: string | null,
  input: PublicFormFormValues,
): Promise<PublicForm> {
  const parsed = publicFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Revisa el formulario.');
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
    throw new Error(parsed.error.issues[0]?.message ?? 'Revisa el formulario.');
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

/** Activa o desactiva un formulario (lo publica o lo retira del público). */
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
