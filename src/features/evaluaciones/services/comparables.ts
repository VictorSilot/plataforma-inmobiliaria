import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Comparable, ComparableFilters } from '../types';
import type { ComparableFormValues } from '../validation';
import { valuePerM2 } from './calculation';

/**
 * Serviço de comparáveis (Etapa 10).
 *
 * Um comparável pertence à BIBLIOTECA GERAL quando seu
 * `valuation_id` é NULL, e a uma avaliação quando tem valor.
 * A fonte (`source`) é NOT NULL na base: um comparável sem
 * fonte não existe e nunca pode entrar no cálculo.
 *
 * Exclusão: não há exclusão física de comparáveis vinculados a uma
 * avaliação concluída; desvincular retorna o comparável à
 * biblioteca (valuation_id = NULL). A exclusão física só é permitida
 * para comparáveis de biblioteca sem uso.
 */

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Valor por m² derivado do valor e da área (null se não há área). */
function derivedValuePerM2(input: ComparableFormValues): number | null {
  return valuePerM2(input.value, input.built_area_m2 ?? null, input.total_area_m2 ?? null);
}

function toInsertRow(companyId: string, input: ComparableFormValues): Record<string, unknown> {
  return {
    company_id: companyId,
    valuation_id: input.valuation_id || null,
    property_id: input.property_id || null,
    source: input.source,
    address_neighborhood: cleanText(input.address_neighborhood),
    address_city: cleanText(input.address_city),
    type: input.type || null,
    total_area_m2: input.total_area_m2 ?? null,
    built_area_m2: input.built_area_m2 ?? null,
    bedrooms: input.bedrooms ?? null,
    condition: input.condition || null,
    value: input.value,
    value_per_m2: derivedValuePerM2(input),
    reference_date: input.reference_date || null,
    source_url: cleanText(input.source_url),
    notes: cleanText(input.notes),
  };
}

/** Comparáveis da empresa com os filtros indicados. */
export async function listComparables(
  companyId: string,
  filters: ComparableFilters = {},
): Promise<Comparable[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('comparables')
    .select('*')
    .eq('company_id', companyId)
    .order('reference_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (filters.libraryOnly) query = query.is('valuation_id', null);
  if (filters.neighborhood) query = query.ilike('address_neighborhood', `%${filters.neighborhood}%`);
  if (filters.type) query = query.eq('type', filters.type);
  if (filters.condition) query = query.eq('condition', filters.condition);
  if (filters.bedrooms !== undefined) query = query.eq('bedrooms', filters.bedrooms);
  if (filters.minArea !== undefined) query = query.gte('total_area_m2', filters.minArea);
  if (filters.maxArea !== undefined) query = query.lte('total_area_m2', filters.maxArea);
  if (filters.minValue !== undefined) query = query.gte('value', filters.minValue);
  if (filters.maxValue !== undefined) query = query.lte('value', filters.maxValue);
  if (filters.referenceDateFrom) query = query.gte('reference_date', filters.referenceDateFrom);
  if (filters.referenceDateTo) query = query.lte('reference_date', filters.referenceDateTo);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Comparable[];
}

/** Comparáveis vinculados a uma avaliação, em ordem de criação. */
export async function listComparablesByValuation(
  companyId: string,
  valuationId: string,
): Promise<Comparable[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('comparables')
    .select('*')
    .eq('company_id', companyId)
    .eq('valuation_id', valuationId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Comparable[];
}

/** Um comparável, ou null se não existe nesta empresa. */
export async function getComparable(
  companyId: string,
  comparableId: string,
): Promise<Comparable | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('comparables')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', comparableId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as Comparable | null;
}

/**
 * Cria um comparável. A fonte é obrigatória (a validação Zod já
 * a exige no formulário e a base a impõe com NOT NULL).
 * Se `valuation_id` vem informado, o comparável nasce vinculado a
 * essa avaliação; se não, nasce na biblioteca geral.
 */
export async function createComparable(
  companyId: string,
  input: ComparableFormValues,
): Promise<Comparable> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('comparables')
    .insert(toInsertRow(companyId, input))
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Comparable;
}

/** Edita um comparável (o valor por m² é recalculado se mudar a área ou o valor). */
export async function updateComparable(
  comparableId: string,
  input: ComparableFormValues,
): Promise<Comparable> {
  const supabase = requireSupabase();
  const row = toInsertRow('', input);
  delete row.company_id;
  const { data, error } = await supabase
    .from('comparables')
    .update(row)
    .eq('id', comparableId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Comparable;
}

/**
 * Vincula um comparável da biblioteca a uma avaliação.
 * O comparável conserva sua fonte: vincular não cria dados novos.
 */
export async function linkComparableToValuation(
  comparableId: string,
  valuationId: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('comparables')
    .update({ valuation_id: valuationId })
    .eq('id', comparableId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Desvincula um comparável de sua avaliação e o retorna à
 * biblioteca geral. As linhas de memória de cálculo que o usavam
 * ficam como estavam (são o registro histórico do cálculo); o
 * avaliador deve recalcular para que o estimado reflita a alteração.
 */
export async function unlinkComparable(comparableId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('comparables')
    .update({ valuation_id: null })
    .eq('id', comparableId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Exclui físicamente um comparável da biblioteca. Só é permitido
 * se não estiver vinculado a nenhuma avaliação: um comparável usado em
 * um cálculo é parte do registro e não é excluído, é desvinculado.
 */
export async function deleteComparable(comparable: Comparable): Promise<void> {
  if (comparable.valuation_id) {
    throw new Error(
      'O comparável está vinculado a uma avaliação e faz parte do seu registro: desvincule-o primeiro em vez de excluí-lo.',
    );
  }
  const supabase = requireSupabase();
  const { error } = await supabase.from('comparables').delete().eq('id', comparable.id);
  if (error) throw new Error(errorMessage(error));
}
