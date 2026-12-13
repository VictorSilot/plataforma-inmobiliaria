import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { FinancialCategory, FinancialCategoryType } from '../types';
import type { FinancialCategoryFormValues } from '../validation';

/**
 * Serviço de categorias financeiras (Etapa 12, §14.2).
 *
 * Sem categorias por padrão no código: cada empresa define as
 * suas (a decisão de quais categorias usa é de Victor; ver o plano
 * de execução, Etapa 12). O seed de teste apenas cria exemplos
 * marcados como DADOS DE TESTE.
 *
 * Exclusão: não há exclusão física de categorias com movimentações; uma
 * categoria deixa de ser usada simplesmente não selecioná-la. A base
 * impede duplicados por (company_id, name, parent_id).
 */

/** Categorias da empresa, ordenadas por tipo e nome. */
export async function listCategories(
  companyId: string,
  type?: FinancialCategoryType,
): Promise<FinancialCategory[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('financial_categories')
    .select('*')
    .eq('company_id', companyId)
    .order('type')
    .order('name');
  if (type) query = query.eq('type', type);
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as FinancialCategory[];
}

/** Cria uma categoria (com subcategoria opcional via parent_id). */
export async function createCategory(
  companyId: string,
  input: FinancialCategoryFormValues,
): Promise<FinancialCategory> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_categories')
    .insert({
      company_id: companyId,
      name: input.name.trim(),
      type: input.type,
      parent_id: input.parent_id || null,
      is_system: false,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FinancialCategory;
}
