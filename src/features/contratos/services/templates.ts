import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { CRECI_CATALOGO, creciFieldsSchema } from '../creciCatalog';
import type {
  ContractTemplate,
  TemplateCategory,
  TemplateField,
  TemplateLanguage,
  TemplateStatus,
} from '../types';

/**
 * Serviço de modelos de contrato (Etapa 6, modelo §6.1).
 *
 * Versionamento: editar um modelo cria uma NOVA versão (nova linha
 * com version + 1) e arquiva a anterior. Os contratos já gerados
 * guardam template_id + template_version e não mudam.
 *
 * A plataforma só guarda o texto que Victor ou seu assessor jurídico
 * fornecem; não redige nem inventa cláusulas legais.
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
  source?: string | null;
  catalogId?: string | null;
  reviewStatus?: string | null;
}

export type UpdateTemplateInput = CreateTemplateInput;

function toDbRow(input: CreateTemplateInput) {
  return {
    name: input.name.trim(),
    category: input.category,
    body: input.body,
    fields_schema: input.fieldsSchema,
    language: input.language,
    source: input.source ?? null,
    catalog_id: input.catalogId ?? null,
    review_status: input.reviewStatus ?? null,
  };
}

/** Modelos da empresa, com busca e filtros. */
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

/** Um modelo da empresa, ou null se não existir / não for da empresa. */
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

/** Cria um modelo novo (versão 1, ativo). */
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
 * Edita um modelo criando uma nova versão: insere uma linha com
 * version + 1 e arquiva a anterior. Retorna o modelo novo.
 */
export async function updateTemplate(
  companyId: string,
  templateId: string,
  input: UpdateTemplateInput,
  userId: string | null,
): Promise<ContractTemplate> {
  const supabase = requireSupabase();
  const current = await getTemplate(companyId, templateId);
  if (!current) throw new Error('Modelo não encontrado.');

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

/** Arquiva um modelo (deixa de ser oferecido para contratos novos). */
export async function archiveTemplate(companyId: string, templateId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contract_templates')
    .update({ status: 'archived' })
    .eq('company_id', companyId)
    .eq('id', templateId);
  if (error) throw new Error(errorMessage(error));
}


/**
 * Importa os 42 modelos de referência do CRECI-MS como modelos editáveis
 * da empresa (Etapa 21). Idempotente: pula os já importados (catalog_id
 * ou nome igual). Nascem em pt-BR, marcados referencia_para_revisao:
 * importar NÃO aprova juridicamente nenhum modelo.
 */
export async function importCreciTemplates(
  companyId: string,
  userId: string | null,
): Promise<{ created: number; skipped: number }> {
  const existing = await listTemplates(companyId, {});
  const knownCatalog = new Set(existing.map((t) => t.catalog_id).filter(Boolean));
  const knownNames = new Set(existing.map((t) => t.name.trim().toLowerCase()));
  let created = 0;
  let skipped = 0;
  for (const entry of CRECI_CATALOGO) {
    if (knownCatalog.has(entry.id) || knownNames.has(entry.titulo.trim().toLowerCase())) {
      skipped += 1;
      continue;
    }
    await createTemplate(
      companyId,
      {
        name: entry.titulo,
        category: entry.categoria,
        body: entry.modelo,
        fieldsSchema: creciFieldsSchema(entry),
        language: 'pt',
        source: entry.fonteArquivoUrl,
        catalogId: entry.id,
        reviewStatus: entry.status,
      },
      userId,
    );
    created += 1;
  }
  return { created, skipped };
}
