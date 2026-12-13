import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { computeCommission, computeSettlement, roundMoney } from './money';
import type {
  Commission,
  CommissionRule,
  CommissionStatus,
  CommissionWithRelations,
  OwnerSettlement,
  OwnerSettlementWithRelations,
  RentalContract,
  RentPayment,
  SettlementStatus,
} from '../types';
import type {
  CommissionFormValues,
  CommissionRuleFormValues,
  SettlementFormValues,
} from '../validation';

/**
 * Serviço de repasses, regras de comissão e comissões (Etapa 7).
 *
 * Dinheiro de terceiros (§1.4 do modelo): o aluguel cobrado do
 * locatário NÃO é receita própria. O repasse registra o valor
 * transferido ao proprietário menos a comissão retida e as despesas
 * autorizadas. A transação financeira única do repasse é criada na
 * Etapa 12 e referencia o repasse (owner_settlements.
 * financial_transaction_id); aqui esse campo fica em NULL.
 *
 * Regras de comissão: configuráveis por empresa, SEM valores
 * padrão. A interface exige definir a porcentagem ao criar a regra;
 * o seed traz apenas UMA regra de EXEMPLO DE TESTE.
 */

// ---------------------------------------------------------------------------
// Regras de comissão
// ---------------------------------------------------------------------------

/** Regras de comissão da empresa (ativas primeiro). */
export async function listCommissionRules(companyId: string): Promise<CommissionRule[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('commission_rules')
    .select('*')
    .eq('company_id', companyId)
    .order('is_active', { ascending: false })
    .order('name');
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CommissionRule[];
}

/** Uma regra de comissão, ou null se não existir nesta empresa. */
export async function getCommissionRule(
  companyId: string,
  ruleId: string,
): Promise<CommissionRule | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('commission_rules')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', ruleId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as CommissionRule | null;
}

/**
 * Cria uma regra de comissão. A porcentagem é obrigatória e é definida
 * pela empresa: não há nenhum valor padrão no sistema.
 */
export async function createCommissionRule(
  companyId: string,
  input: CommissionRuleFormValues,
): Promise<CommissionRule> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('commission_rules')
    .insert({
      company_id: companyId,
      name: input.name.trim(),
      type: input.type,
      percent: input.percent,
      min_value: input.min_value ?? null,
      max_value: input.max_value ?? null,
      is_active: input.is_active,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CommissionRule;
}

/** Ativa ou desativa uma regra (exclusão lógica: a regra é conservada). */
export async function setCommissionRuleActive(ruleId: string, isActive: boolean): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('commission_rules')
    .update({ is_active: isActive })
    .eq('id', ruleId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Repasses ao proprietário
// ---------------------------------------------------------------------------

export interface SettlementComputation {
  tenantPaidValue: number;
  commissionValue: number;
  expensesValue: number;
  netValue: number;
  hasCommissionRule: boolean;
}

/**
 * Calcula o repasse de um mês a partir dos pagamentos reais da
 * locação nesse mês (paid_at dentro do mês) e da porcentagem de
 * comissão do contrato. As despesas autorizadas são informadas pelo usuário.
 * Se o contrato não tiver comissão configurada, a comissão é 0.
 */
export function computeMonthlySettlement(
  payments: RentPayment[],
  referenceMonth: string,
  rental: RentalContract,
  expensesValue: number,
): SettlementComputation {
  const tenantPaidValue = roundMoney(
    payments
      .filter((payment) => payment.paid_at.slice(0, 7) === referenceMonth)
      .reduce((sum, payment) => sum + Number(payment.value), 0),
  );
  return computeSettlement({
    tenantPaidValue,
    commissionPercent: rental.admin_commission_percent,
    expensesValue,
  });
}

/**
 * Cria o repasse mensal de uma locação resolvendo o proprietário
 * a partir do contrato. É a variante que a interface usa.
 */
export async function createSettlementForRental(
  companyId: string,
  rental: RentalContract,
  input: Omit<SettlementFormValues, 'rental_contract_id' | 'tenant_paid_value' | 'commission_percent' | 'expenses_value'> & {
    tenantPaidValue: number;
    expensesValue: number;
  },
): Promise<OwnerSettlement> {
  const supabase = requireSupabase();
  const computed = computeSettlement({
    tenantPaidValue: input.tenantPaidValue,
    commissionPercent: rental.admin_commission_percent,
    expensesValue: input.expensesValue,
  });
  const { data, error } = await supabase
    .from('owner_settlements')
    .insert({
      company_id: companyId,
      rental_contract_id: rental.id,
      owner_id: rental.owner_id,
      reference_month: input.reference_month,
      tenant_paid_value: computed.tenantPaidValue,
      commission_value: computed.commissionValue,
      expenses_value: computed.expensesValue,
      net_value: computed.netValue,
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as OwnerSettlement;
}

/** Repasses de um mês, com o proprietário e o imóvel resolvidos. */
export async function listSettlementsByMonth(
  companyId: string,
  referenceMonth: string,
): Promise<OwnerSettlementWithRelations[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('owner_settlements')
    .select('*')
    .eq('company_id', companyId)
    .eq('reference_month', referenceMonth)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const settlements = (data ?? []) as OwnerSettlement[];

  const ownerIds = [...new Set(settlements.map((s) => s.owner_id))];
  const rentalIds = [...new Set(settlements.map((s) => s.rental_contract_id))];
  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name')
    .in('id', ownerIds);
  if (contactsError) throw new Error(errorMessage(contactsError));
  const { data: rentals, error: rentalsError } = await supabase
    .from('rental_contracts')
    .select('id, property_id')
    .in('id', rentalIds);
  if (rentalsError) throw new Error(errorMessage(rentalsError));
  const propertyIds = [...new Set(((rentals ?? []) as RentalContract[]).map((r) => r.property_id))];
  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, title')
    .in('id', propertyIds);
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const contactById = new Map(
    ((contacts ?? []) as Array<{ id: string; full_name: string }>).map((c) => [c.id, c]),
  );
  const rentalById = new Map(
    ((rentals ?? []) as RentalContract[]).map((r) => [r.id, r]),
  );
  const propertyById = new Map(
    ((properties ?? []) as Array<{ id: string; title: string }>).map((p) => [p.id, p]),
  );

  return settlements.map((settlement) => ({
    ...settlement,
    owner_name: contactById.get(settlement.owner_id)?.full_name ?? 'Proprietário sem nome',
    property_title:
      propertyById.get(rentalById.get(settlement.rental_contract_id)?.property_id ?? '')?.title ??
      'Imóvel sem título',
  }));
}

/** Repasses de uma locação (todos os meses, os mais recentes primeiro). */
export async function listSettlementsByRental(
  companyId: string,
  rentalId: string,
): Promise<OwnerSettlement[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('owner_settlements')
    .select('*')
    .eq('company_id', companyId)
    .eq('rental_contract_id', rentalId)
    .order('reference_month', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as OwnerSettlement[];
}

/**
 * Marca um repasse como pago (transferência ao proprietário) com
 * sua data de transferência. Não cria a transação financeira: isso é
 * da Etapa 12 (o campo financial_transaction_id fica em NULL).
 */
export async function markSettlementPaid(
  settlementId: string,
  transferDate: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('owner_settlements')
    .update({ status: 'paid', transfer_date: transferDate })
    .eq('id', settlementId);
  if (error) throw new Error(errorMessage(error));
}

/** Muda o estado de um repasse (ex.: cancelar). */
export async function setSettlementStatus(
  settlementId: string,
  status: SettlementStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('owner_settlements')
    .update({ status })
    .eq('id', settlementId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Comissões de corretores
// ---------------------------------------------------------------------------

/**
 * Registra a comissão de um corretor segundo uma regra configurada: o
 * valor é calculado com a regra (base × % com piso/teto), nunca manualmente.
 */
export async function createCommission(
  companyId: string,
  input: CommissionFormValues,
): Promise<Commission> {
  const supabase = requireSupabase();
  const rule = await getCommissionRule(companyId, input.commission_rule_id);
  if (!rule) throw new Error('A regra de comissão selecionada não existe.');
  if (!rule.is_active) throw new Error('A regra de comissão selecionada está inativa.');
  const value = computeCommission(input.base_value, {
    percent: rule.percent,
    minValue: rule.min_value,
    maxValue: rule.max_value,
  });
  const { data, error } = await supabase
    .from('commissions')
    .insert({
      company_id: companyId,
      broker_id: input.broker_id,
      commission_rule_id: rule.id,
      source_type: input.source_type,
      source_id: input.source_id,
      base_value: input.base_value,
      percent: rule.percent,
      value,
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Commission;
}

/** Comissões de um corretor, com a regra resolvida, as mais recentes primeiro. */
export async function listCommissionsByBroker(
  companyId: string,
  brokerId: string,
): Promise<CommissionWithRelations[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('commissions')
    .select('*')
    .eq('company_id', companyId)
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return enrichCommissions(companyId, (data ?? []) as Commission[]);
}

/** Comissões da empresa em um mês (por data de criação), com a regra resolvida. */
export async function listCommissionsByMonth(
  companyId: string,
  referenceMonth: string,
): Promise<CommissionWithRelations[]> {
  const supabase = requireSupabase();
  const start = `${referenceMonth}-01T00:00:00.000Z`;
  const [year, month] = referenceMonth.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${referenceMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`;
  const { data, error } = await supabase
    .from('commissions')
    .select('*')
    .eq('company_id', companyId)
    .gte('created_at', start)
    .lte('created_at', end)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return enrichCommissions(companyId, (data ?? []) as Commission[]);
}

async function enrichCommissions(
  companyId: string,
  commissions: Commission[],
): Promise<CommissionWithRelations[]> {
  const supabase = requireSupabase();
  const brokerIds = [...new Set(commissions.map((c) => c.broker_id))];
  const ruleIds = [...new Set(commissions.map((c) => c.commission_rule_id).filter((id): id is string => id !== null))];

  const { data: brokers, error: brokersError } = await supabase
    .from('brokers')
    .select('id, user_id')
    .in('id', brokerIds);
  if (brokersError) throw new Error(errorMessage(brokersError));
  const brokerRows = (brokers ?? []) as Array<{ id: string; user_id: string }>;
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', brokerRows.map((b) => b.user_id));
  if (profilesError) throw new Error(errorMessage(profilesError));
  const profileById = new Map(
    ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
  );
  const brokerNameById = new Map(
    brokerRows.map((b) => [b.id, profileById.get(b.user_id)?.full_name ?? 'Corretor sem nome']),
  );

  let ruleNameById = new Map<string, string>();
  if (ruleIds.length > 0) {
    const { data: rules, error: rulesError } = await supabase
      .from('commission_rules')
      .select('id, name')
      .eq('company_id', companyId)
      .in('id', ruleIds);
    if (rulesError) throw new Error(errorMessage(rulesError));
    ruleNameById = new Map(
      ((rules ?? []) as Array<{ id: string; name: string }>).map((r) => [r.id, r.name]),
    );
  }

  return commissions.map((commission) => ({
    ...commission,
    broker_name: brokerNameById.get(commission.broker_id) ?? 'Corretor sem nome',
    rule_name: commission.commission_rule_id
      ? (ruleNameById.get(commission.commission_rule_id) ?? 'Regra sem nome')
      : null,
  }));
}

/** Muda o estado de uma comissão (aprovar, pagar, cancelar). */
export async function setCommissionStatus(
  commissionId: string,
  status: CommissionStatus,
  paidAt: string | null = null,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('commissions')
    .update({ status, paid_at: status === 'paid' ? (paidAt ?? new Date().toISOString()) : null })
    .eq('id', commissionId);
  if (error) throw new Error(errorMessage(error));
}
