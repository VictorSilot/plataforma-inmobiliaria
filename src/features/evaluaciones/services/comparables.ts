import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Comparable, ComparableFilters } from '../types';
import type { ComparableFormValues } from '../validation';
import { valuePerM2 } from './calculation';

/**
 * Servicio de comparables (Etapa 10).
 *
 * Un comparable pertenece a la BIBLIOTECA GENERAL cuando su
 * `valuation_id` es NULL, y a una evaluación cuando tiene valor.
 * La fuente (`source`) es NOT NULL en la base: un comparable sin
 * fuente no existe y nunca puede entrar en el cálculo.
 *
 * Borrado: no hay borrado físico de comparables vinculados a una
 * evaluación concluida; desvincular devuelve el comparable a la
 * biblioteca (valuation_id = NULL). El borrado físico solo se permite
 * para comparables de biblioteca sin uso.
 */

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Valor por m² derivado del valor y el área (null si no hay área). */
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

/** Comparables de la empresa con los filtros indicados. */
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

/** Comparables vinculados a una evaluación, en orden de creación. */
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

/** Un comparable, o null si no existe en esta empresa. */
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
 * Crea un comparable. La fuente es obligatoria (la validación Zod ya
 * la exige en el formulario y la base la impone con NOT NULL).
 * Si `valuation_id` viene informado, el comparable nace vinculado a
 * esa evaluación; si no, nace en la biblioteca general.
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

/** Edita un comparable (el valor por m² se recalcula si cambia el área o el valor). */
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
 * Vincula un comparable de la biblioteca a una evaluación.
 * El comparable conserva su fuente: vincular no crea datos nuevos.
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
 * Desvincula un comparable de su evaluación y lo devuelve a la
 * biblioteca general. Las líneas de memoria de cálculo que lo usaban
 * quedan como estaban (son el registro histórico del cálculo); el
 * evaluador debe recalcular para que el estimado refleje el cambio.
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
 * Borra físicamente un comparable de la biblioteca. Solo se permite
 * si no está vinculado a ninguna evaluación: un comparable usado en
 * un cálculo es parte del registro y no se borra, se desvincula.
 */
export async function deleteComparable(comparable: Comparable): Promise<void> {
  if (comparable.valuation_id) {
    throw new Error(
      'El comparable está vinculado a una evaluación y forma parte de su registro: desvincúlalo primero en lugar de borrarlo.',
    );
  }
  const supabase = requireSupabase();
  const { error } = await supabase.from('comparables').delete().eq('id', comparable.id);
  if (error) throw new Error(errorMessage(error));
}
