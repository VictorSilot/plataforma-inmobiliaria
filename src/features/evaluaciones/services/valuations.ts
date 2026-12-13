import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  Comparable,
  Valuation,
  ValuationItem,
  ValuationStatus,
  ValuationWithRelations,
} from '../types';
import type { ConclusionFormValues, ValuationFormValues } from '../validation';
import { calculateEstimate, type ComparableForCalculation } from './calculation';
import { listComparablesByValuation } from './comparables';

/**
 * Serviço de avaliações (Etapa 10).
 *
 * As consultas unem imóvel, contatos e corretor em JavaScript
 * (como em alquileres/services/rentals.ts) em vez de usar
 * embeds do PostgREST, para não depender do nome gerado
 * da chave estrangeira.
 *
 * Exclusão: não há exclusão física; uma avaliação é cancelada alterando
 * seu estado. Os comparáveis, a memória de cálculo e o PTAM são
 * conservados como registro.
 *
 * APROVAÇÃO DO PTAM: só um humano qualificado aprova, pela
 * interface, com seu perfil registrado (approved_by) e a data
 * (approved_at). A aprovação exige um valor concluído e o estado
 * 'done'. Alterar o valor concluído depois de aprovar LIMPA a
 * aprovação: é preciso aprovar novamente. A entrega ('delivered')
 * exige aprovação prévia.
 */

interface PropertyRow {
  id: string;
  code: string;
  title: string;
  type: string;
  condition: string | null;
  total_area_m2: number | null;
  built_area_m2: number | null;
  bedrooms: number;
  address_street: string | null;
  address_number: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
}

interface ContactRow {
  id: string;
  full_name: string;
}

interface BrokerRow {
  id: string;
  user_id: string;
  creci: string;
  creci_state: string;
}

function propertyAddress(property: PropertyRow | undefined): string {
  if (!property) return '—';
  const parts = [
    [property.address_street, property.address_number].filter(Boolean).join(' '),
    property.address_neighborhood,
    [property.address_city, property.address_state].filter(Boolean).join('/'),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

async function enrichValuations(valuations: Valuation[]): Promise<ValuationWithRelations[]> {
  const supabase = requireSupabase();
  const propertyIds = [...new Set(valuations.map((v) => v.property_id).filter((id): id is string => id !== null))];
  const requesterIds = [...new Set(valuations.map((v) => v.requester_id))];
  const appraiserIds = [...new Set(valuations.map((v) => v.appraiser_id).filter((id): id is string => id !== null))];
  const approverIds = [...new Set(valuations.map((v) => v.approved_by).filter((id): id is string => id !== null))];

  let propertyById = new Map<string, PropertyRow>();
  if (propertyIds.length > 0) {
    const { data, error } = await supabase
      .from('properties')
      .select(
        'id, code, title, type, condition, total_area_m2, built_area_m2, bedrooms, address_street, address_number, address_neighborhood, address_city, address_state',
      )
      .in('id', propertyIds);
    if (error) throw new Error(errorMessage(error));
    propertyById = new Map(((data ?? []) as PropertyRow[]).map((p) => [p.id, p]));
  }

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name')
    .in('id', [...new Set([...requesterIds])]);
  if (contactsError) throw new Error(errorMessage(contactsError));
  const contactById = new Map(((contacts ?? []) as ContactRow[]).map((c) => [c.id, c]));

  let brokerById = new Map<string, BrokerRow>();
  let profileById = new Map<string, { id: string; full_name: string }>();
  if (appraiserIds.length > 0) {
    const { data: brokers, error: brokersError } = await supabase
      .from('brokers')
      .select('id, user_id, creci, creci_state')
      .in('id', appraiserIds);
    if (brokersError) throw new Error(errorMessage(brokersError));
    brokerById = new Map(((brokers ?? []) as BrokerRow[]).map((b) => [b.id, b]));
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', [...brokerById.values()].map((b) => b.user_id));
    if (profilesError) throw new Error(errorMessage(profilesError));
    profileById = new Map(
      ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
    );
  }

  if (approverIds.length > 0) {
    const { data: approvers, error: approversError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', approverIds);
    if (approversError) throw new Error(errorMessage(approversError));
    for (const approver of (approvers ?? []) as Array<{ id: string; full_name: string }>) {
      profileById.set(approver.id, approver);
    }
  }

  // Número de comparáveis vinculados a cada avaliação.
  const { data: comparables, error: comparablesError } = await supabase
    .from('comparables')
    .select('id, valuation_id')
    .in(
      'valuation_id',
      valuations.map((v) => v.id),
    );
  if (comparablesError) throw new Error(errorMessage(comparablesError));
  const comparablesCount = new Map<string, number>();
  for (const comparable of (comparables ?? []) as Array<{ id: string; valuation_id: string | null }>) {
    if (!comparable.valuation_id) continue;
    comparablesCount.set(comparable.valuation_id, (comparablesCount.get(comparable.valuation_id) ?? 0) + 1);
  }

  return valuations.map((valuation) => {
    const property = valuation.property_id ? propertyById.get(valuation.property_id) : undefined;
    const broker = valuation.appraiser_id ? brokerById.get(valuation.appraiser_id) : undefined;
    return {
      ...valuation,
      property_code: property?.code ?? null,
      property_title: property?.title ?? null,
      property_address: propertyAddress(property),
      property_type: (property?.type ?? null) as ValuationWithRelations['property_type'],
      property_condition: (property?.condition ?? null) as ValuationWithRelations['property_condition'],
      property_total_area_m2: property?.total_area_m2 ?? null,
      property_built_area_m2: property?.built_area_m2 ?? null,
      property_bedrooms: property?.bedrooms ?? null,
      requester_name: contactById.get(valuation.requester_id)?.full_name ?? 'Solicitante sem nome',
      appraiser_name: broker ? (profileById.get(broker.user_id)?.full_name ?? 'Avaliador sem nome') : null,
      appraiser_creci: broker ? `${broker.creci}/${broker.creci_state}` : null,
      approved_by_name: valuation.approved_by
        ? (profileById.get(valuation.approved_by)?.full_name ?? 'Aprovador sem nome')
        : null,
      comparables_count: comparablesCount.get(valuation.id) ?? 0,
    };
  });
}

export interface ValuationFilters {
  status?: ValuationStatus;
  propertyId?: string;
  purpose?: string;
}

/** Avaliações da empresa, com relações resolvidas. */
export async function listValuations(
  companyId: string,
  filters: ValuationFilters = {},
): Promise<ValuationWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('valuations')
    .select('*')
    .eq('company_id', companyId)
    .order('requested_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.propertyId) query = query.eq('property_id', filters.propertyId);
  if (filters.purpose) query = query.eq('purpose', filters.purpose);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichValuations((data ?? []) as Valuation[]);
}

/** Uma avaliação com suas relações, ou null se não existe nesta empresa. */
export async function getValuation(
  companyId: string,
  valuationId: string,
): Promise<ValuationWithRelations | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('valuations')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', valuationId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [enriched] = await enrichValuations([data as Valuation]);
  return enriched;
}

/** Histórico de avaliações de um imóvel, da mais recente à mais antiga. */
export async function listValuationsByProperty(
  companyId: string,
  propertyId: string,
): Promise<ValuationWithRelations[]> {
  return listValuations(companyId, { propertyId });
}

/** Cria uma avaliação (estado inicial 'requested'). */
export async function createValuation(
  companyId: string,
  input: ValuationFormValues,
): Promise<Valuation> {
  const supabase = requireSupabase();
  const marketData: Record<string, string> = {};
  if (input.indice_referencia?.trim()) marketData.indice_referencia = input.indice_referencia.trim();
  if (input.fuente_datos_mercado?.trim()) marketData.fuente_datos_mercado = input.fuente_datos_mercado.trim();
  const { data, error } = await supabase
    .from('valuations')
    .insert({
      company_id: companyId,
      property_id: input.property_id || null,
      requester_id: input.requester_id,
      appraiser_id: input.appraiser_id || null,
      purpose: input.purpose,
      method: input.method,
      market_data: marketData,
      conclusion_notes: input.conclusion_notes?.trim() || null,
      status: 'requested',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Valuation;
}

/** Altera o estado de uma avaliação (sem tocar a aprovação). */
export async function setValuationStatus(
  valuationId: string,
  status: ValuationStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('valuations').update({ status }).eq('id', valuationId);
  if (error) throw new Error(errorMessage(error));
}

/** Linhas de memória de cálculo de uma avaliação, em ordem. */
export async function listValuationItems(
  companyId: string,
  valuationId: string,
): Promise<ValuationItem[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('valuation_items')
    .select('*')
    .eq('company_id', companyId)
    .eq('valuation_id', valuationId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ValuationItem[];
}

export interface AdjustmentInput {
  comparableId: string;
  adjustmentAmount: number;
  adjustmentReason: string | null;
}

/**
 * Salva o cálculo de uma avaliação: calcula o estimado com o
 * módulo puro (services/calculation.ts), substitui a memória de
 * cálculo anterior pela nova e define o valor concluído igual ao
 * estimado, com estado 'done'.
 *
 * REJEITA o cálculo se algum comparável não tem fonte registrada
 * (o erro de calculateEstimate o indica). Se a avaliação já
 * estava aprovada e o valor concluído muda, a aprovação é
 * limpa: é preciso aprovar novamente o PTAM.
 */
export async function saveCalculation(
  companyId: string,
  valuation: Valuation,
  comparables: Comparable[],
  adjustments: AdjustmentInput[],
): Promise<{ estimate: number }> {
  const inputs: ComparableForCalculation[] = comparables.map((comparable) => {
    const adjustment = adjustments.find((a) => a.comparableId === comparable.id);
    return {
      id: comparable.id,
      value: comparable.value,
      source: comparable.source,
      adjustmentAmount: adjustment?.adjustmentAmount ?? 0,
      adjustmentReason: adjustment?.adjustmentReason ?? undefined,
    };
  });
  // calculateEstimate lança se não há comparáveis ou se algum não
  // tem fonte: o salvamento não chega a tocar a base.
  const result = calculateEstimate(inputs);

  const supabase = requireSupabase();
  const { error: deleteError } = await supabase
    .from('valuation_items')
    .delete()
    .eq('company_id', companyId)
    .eq('valuation_id', valuation.id);
  if (deleteError) throw new Error(errorMessage(deleteError));

  if (result.lines.length > 0) {
    const rows = result.lines.map((line, index) => {
      const comparable = comparables.find((c) => c.id === line.comparableId);
      const reason = line.adjustmentReason
        ? ` Ajuste: ${line.adjustmentReason}.`
        : ' Sem ajuste.';
      return {
        company_id: companyId,
        valuation_id: valuation.id,
        comparable_id: line.comparableId,
        description:
          `Comparável (${comparable?.source ?? 'sem fonte'}): ` +
          `valor ${line.value.toFixed(2)} + ajuste ${line.adjustmentAmount.toFixed(2)} = ` +
          `${line.adjustedValue.toFixed(2)}.${reason}`,
        factor: line.factor,
        adjusted_value: line.adjustedValue,
        sort_order: index,
      };
    });
    const { error: insertError } = await supabase.from('valuation_items').insert(rows);
    if (insertError) throw new Error(errorMessage(insertError));
  }

  const approvalCleared =
    valuation.approved_at !== null && valuation.conclusion_value !== result.estimate;
  const { error: updateError } = await supabase
    .from('valuations')
    .update({
      conclusion_value: result.estimate,
      status: 'done',
      ...(approvalCleared ? { approved_by: null, approved_at: null } : {}),
    })
    .eq('id', valuation.id);
  if (updateError) throw new Error(errorMessage(updateError));

  return { estimate: result.estimate };
}

/**
 * Atualiza o valor concluído e seu fundamentação (julgamento do
 * avaliador; pode diferir do estimado). Se a avaliação já estava
 * aprovada e o valor muda, a aprovação é limpa.
 */
export async function updateConclusion(
  valuation: Valuation,
  input: ConclusionFormValues,
): Promise<void> {
  const supabase = requireSupabase();
  const approvalCleared =
    valuation.approved_at !== null && valuation.conclusion_value !== input.conclusion_value;
  const { error } = await supabase
    .from('valuations')
    .update({
      conclusion_value: input.conclusion_value,
      conclusion_notes: input.conclusion_notes?.trim() || null,
      ...(approvalCleared ? { approved_by: null, approved_at: null } : {}),
    })
    .eq('id', valuation.id);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Aprova o PTAM. Só um humano qualificado o faz pela
 * interface, com seu perfil como aprovador. Exige valor concluído e
 * estado 'done'. A IA nunca aprova: não há nenhum caminho de código
 * que aprove sem um approverId de um usuário real.
 */
export async function approveValuation(
  valuation: Valuation,
  approverProfileId: string,
): Promise<void> {
  if (!approverProfileId) {
    throw new Error('A aprovação do PTAM exige um profissional responsável (aprovador).');
  }
  if (valuation.conclusion_value === null || valuation.conclusion_value === undefined) {
    throw new Error('Não é possível aprovar um PTAM sem valor concluído.');
  }
  if (valuation.status !== 'done') {
    throw new Error('Só é possível aprovar uma avaliação concluída (estado "Concluída").');
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('valuations')
    .update({ approved_by: approverProfileId, approved_at: new Date().toISOString() })
    .eq('id', valuation.id);
  if (error) throw new Error(errorMessage(error));
}

/** Marca a avaliação como entregue. Exige aprovação prévia do PTAM. */
export async function markValuationDelivered(valuation: Valuation): Promise<void> {
  if (!valuation.approved_at) {
    throw new Error('Não é possível entregar um PTAM que ainda é rascunho: primeiro um profissional deve aprová-lo.');
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('valuations')
    .update({ status: 'delivered', delivered_at: new Date().toISOString() })
    .eq('id', valuation.id);
  if (error) throw new Error(errorMessage(error));
}

/** Comparáveis vinculados + memória de cálculo, juntos, para a ficha. */
export async function getValuationCalculation(
  companyId: string,
  valuationId: string,
): Promise<{ comparables: Comparable[]; items: ValuationItem[] }> {
  const [comparables, items] = await Promise.all([
    listComparablesByValuation(companyId, valuationId),
    listValuationItems(companyId, valuationId),
  ]);
  return { comparables, items };
}
