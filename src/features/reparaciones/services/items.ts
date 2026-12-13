import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { roundMoney } from './totals';
import type { RepairItem, RepairItemStatus } from '../types';
import type { RepairItemFormValues } from '../validation';

/**
 * Serviço de itens de reparação/investimento (Etapa 9).
 *
 * O total da linha é calculado na aplicação (quantidade × valor
 * unitário, quando há valor unitário) e é salvo em `total_value`.
 * A soma dos itens é o orçamento detalhado do projeto e, se
 * o projeto não tem valor estimado, o investimento inicial prevista
 * (ver services/totals.ts).
 */

/** Itens de um projeto, em ordem de criação. */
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

/** Cria um item do projeto (estado inicial 'pending'). */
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

/** Altera o estado de um item (pendente → concluído/cancelado). */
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
