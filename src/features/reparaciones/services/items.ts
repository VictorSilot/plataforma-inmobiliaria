import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { roundMoney } from './totals';
import type { RepairItem, RepairItemStatus } from '../types';
import type { RepairItemFormValues } from '../validation';

/**
 * Servicio de ítems de reparación/inversión (Etapa 9).
 *
 * El total de la línea se calcula en la aplicación (cantidad × valor
 * unitario, cuando hay valor unitario) y se guarda en `total_value`.
 * La suma de los ítems es el presupuesto detallado del proyecto y, si
 * el proyecto no tiene valor estimado, la inversión inicial prevista
 * (ver services/totals.ts).
 */

/** Ítems de un proyecto, en orden de creación. */
export async function listRepairItems(
  companyId: string,
  repairProjectId: string,
): Promise<RepairItem[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_items')
    .select('*')
    .eq('company_id', companyId)
    .eq('repair_project_id', repairProjectId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RepairItem[];
}

/** Crea un ítem del proyecto (estado inicial 'pending'). */
export async function createRepairItem(
  companyId: string,
  repairProjectId: string,
  input: RepairItemFormValues,
): Promise<RepairItem> {
  const supabase = requireSupabase();
  const totalValue =
    input.unit_value === null || input.unit_value === undefined
      ? null
      : roundMoney(input.quantity * input.unit_value);
  const { data, error } = await supabase
    .from('repair_items')
    .insert({
      company_id: companyId,
      repair_project_id: repairProjectId,
      description: input.description.trim(),
      quantity: input.quantity,
      unit_value: input.unit_value ?? null,
      total_value: totalValue,
      status: 'pending',
      supplier_id: input.supplier_id || null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RepairItem;
}

/** Cambia el estado de un ítem (pendiente → concluido/cancelado). */
export async function setRepairItemStatus(
  companyId: string,
  itemId: string,
  status: RepairItemStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('repair_items')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', itemId);
  if (error) throw new Error(errorMessage(error));
}
