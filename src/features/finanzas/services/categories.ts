import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { FinancialCategory, FinancialCategoryType } from '../types';
import type { FinancialCategoryFormValues } from '../validation';

/**
 * Servicio de categorías financieras (Etapa 12, §14.2).
 *
 * Sin categorías por defecto en el código: cada empresa define las
 * suyas (la decisión de qué categorías usa es de Victor; ver el plan
 * de ejecución, Etapa 12). El seed de prueba solo crea ejemplos
 * marcados como DATOS DE PRUEBA.
 *
 * Borrado: no hay borrado físico de categorías con movimientos; una
 * categoría se deja de usar simplemente no seleccionándola. La base
 * impide duplicados por (company_id, name, parent_id).
 */

/** Categorías de la empresa, ordenadas por tipo y nombre. */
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

/** Crea una categoría (con subcategoría opcional vía parent_id). */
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
