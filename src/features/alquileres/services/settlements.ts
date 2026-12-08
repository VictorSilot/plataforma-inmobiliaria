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
 * Servicio de liquidaciones, reglas de comisión y comisiones (Etapa 7).
 *
 * Dinero de terceros (§1.4 del modelo): el alquiler cobrado al
 * inquilino NO es ingreso propio. La liquidación registra lo
 * transferido al propietario menos la comisión retenida y los gastos
 * autorizados. La transacción financiera única del repasse se crea en
 * la Etapa 12 y referencia la liquidación (owner_settlements.
 * financial_transaction_id); aquí ese campo queda en NULL.
 *
 * Reglas de comisión: configurables por empresa, SIN valores por
 * defecto. La interfaz exige definir el porcentaje al crear la regla;
 * el seed solo trae UNA regla de EJEMPLO DE PRUEBA.
 */

// ---------------------------------------------------------------------------
// Reglas de comisión
// ---------------------------------------------------------------------------

/** Reglas de comisión de la empresa (activas primero). */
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

/** Una regla de comisión, o null si no existe en esta empresa. */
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
 * Crea una regla de comisión. El porcentaje es obligatorio y lo define
 * la empresa: no hay ningún valor por defecto en el sistema.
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

/** Activa o desactiva una regla (borrado lógico: la regla se conserva). */
export async function setCommissionRuleActive(ruleId: string, isActive: boolean): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('commission_rules')
    .update({ is_active: isActive })
    .eq('id', ruleId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Liquidaciones al propietario
// ---------------------------------------------------------------------------

export interface SettlementComputation {
  tenantPaidValue: number;
  commissionValue: number;
  expensesValue: number;
  netValue: number;
  hasCommissionRule: boolean;
}

/**
 * Calcula la liquidación de un mes a partir de los pagos reales del
 * alquiler en ese mes (paid_at dentro del mes) y del porcentaje de
 * comisión del contrato. Los gastos autorizados los informa el usuario.
 * Si el contrato no tiene comisión configurada, la comisión es 0.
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
 * Crea la liquidación mensual de un alquiler resolviendo el propietario
 * desde el contrato. Es la variante que usa la interfaz.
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

/** Liquidaciones de un mes, con el propietario y el inmueble resueltos. */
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
    owner_name: contactById.get(settlement.owner_id)?.full_name ?? 'Propietario sin nombre',
    property_title:
      propertyById.get(rentalById.get(settlement.rental_contract_id)?.property_id ?? '')?.title ??
      'Inmueble sin título',
  }));
}

/** Liquidaciones de un alquiler (todas los meses, las más recientes primero). */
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
 * Marca una liquidación como pagada (transferencia al propietario) con
 * su fecha de transferencia. No crea la transacción financiera: eso es
 * de la Etapa 12 (el campo financial_transaction_id queda en NULL).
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

/** Cambia el estado de una liquidación (p. ej. cancelar). */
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
// Comisiones de corredores
// ---------------------------------------------------------------------------

/**
 * Registra la comisión de un corredor según una regla configurada: el
 * valor se calcula con la regla (base × % con piso/techo), nunca a mano.
 */
export async function createCommission(
  companyId: string,
  input: CommissionFormValues,
): Promise<Commission> {
  const supabase = requireSupabase();
  const rule = await getCommissionRule(companyId, input.commission_rule_id);
  if (!rule) throw new Error('La regla de comisión seleccionada no existe.');
  if (!rule.is_active) throw new Error('La regla de comisión seleccionada está inactiva.');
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

/** Comisiones de un corredor, con la regla resuelta, las más recientes primero. */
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

/** Comisiones de la empresa en un mes (por fecha de creación), con la regla resuelta. */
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
    brokerRows.map((b) => [b.id, profileById.get(b.user_id)?.full_name ?? 'Corredor sin nombre']),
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
    broker_name: brokerNameById.get(commission.broker_id) ?? 'Corredor sin nombre',
    rule_name: commission.commission_rule_id
      ? (ruleNameById.get(commission.commission_rule_id) ?? 'Regla sin nombre')
      : null,
  }));
}

/** Cambia el estado de una comisión (aprobar, pagar, cancelar). */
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
