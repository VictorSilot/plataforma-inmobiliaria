import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ContractTemplate,
  TemplateCategory,
  TemplateField,
  TemplateLanguage,
  TemplateStatus,
} from '../types';

/**
 * Servicio de plantillas de contrato (Etapa 6, modelo §6.1).
 *
 * Versionado: editar una plantilla crea una NUEVA versión (nueva fila
 * con version + 1) y archiva la anterior. Los contratos ya generados
 * guardan template_id + template_version y no cambian.
 *
 * La plataforma solo guarda el texto que Victor o su asesor jurídico
 * aportan; no redacta ni inventa cláusulas legales.
 */

export interface TemplateFilters {
  status?: TemplateStatus | '';
  category?: TemplateCategory | '';
  search?: string;
}

export interface CreateTemplateInput {
  name: string;
  category: TemplateCategory;
  body: string;
  fieldsSchema: TemplateField[];
  language: TemplateLanguage;
}

export type UpdateTemplateInput = CreateTemplateInput;

function toDbRow(input: CreateTemplateInput) {
  return {
    name: input.name.trim(),
    category: input.category,
    body: input.body,
    fields_schema: input.fieldsSchema,
    language: input.language,
  };
}

/** Plantillas de la empresa, con búsqueda y filtros. */
export async function listTemplates(
  companyId: string,
  filters: TemplateFilters = {},
): Promise<ContractTemplate[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('contract_templates')
    .select('*')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '')}%`;
    query = query.or(`name.ilike.${pattern},body.ilike.${pattern}`);
  }
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.category) query = query.eq('category', filters.category);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContractTemplate[];
}

/** Una plantilla de la empresa, o null si no existe / no es de la empresa. */
export async function getTemplate(
  companyId: string,
  templateId: string,
): Promise<ContractTemplate | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contract_templates')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', templateId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractTemplate | null;
}

/** Crea una plantilla nueva (versión 1, activa). */
export async function createTemplate(
  companyId: string,
  input: CreateTemplateInput,
  userId: string | null,
): Promise<ContractTemplate> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contract_templates')
    .insert({
      company_id: companyId,
      version: 1,
      status: 'active',
      created_by: userId,
      ...toDbRow(input),
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ContractTemplate;
}

/**
 * Edita una plantilla creando una nueva versión: inserta una fila con
 * version + 1 y archiva la anterior. Devuelve la plantilla nueva.
 */
export async function updateTemplate(
  companyId: string,
  templateId: string,
  input: UpdateTemplateInput,
  userId: string | null,
): Promise<ContractTemplate> {
  const supabase = requireSupabase();
  const current = await getTemplate(companyId, templateId);
  if (!current) throw new Error('Plantilla no encontrada.');

  const { data, error } = await supabase
    .from('contract_templates')
    .insert({
      company_id: companyId,
      version: current.version + 1,
      status: 'active',
      created_by: userId,
      ...toDbRow(input),
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));

  const { error: archiveError } = await supabase
    .from('contract_templates')
    .update({ status: 'archived' })
    .eq('company_id', companyId)
    .eq('id', templateId);
  if (archiveError) throw new Error(errorMessage(archiveError));

  return data as ContractTemplate;
}

/** Archiva una plantilla (deja de ofrecerse para contratos nuevos). */
export async function archiveTemplate(companyId: string, templateId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contract_templates')
    .update({ status: 'archived' })
    .eq('company_id', companyId)
    .eq('id', templateId);
  if (error) throw new Error(errorMessage(error));
}
