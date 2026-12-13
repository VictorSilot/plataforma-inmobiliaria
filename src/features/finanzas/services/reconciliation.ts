import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { DEDUP_ENTITY_TYPES, type FinancialTransaction } from '../types';
import type { Commission, OwnerSettlement, RentPayment } from '@/features/alquileres/types';
import type { RepairPayment } from '@/features/reparaciones/types';
import { findTransactionBySource } from './transactions';

/**
 * Conciliação de finanças com aluguéis (Etapa 7) e reparos
 * (Etapa 9) — Etapa 12, §1.4 do modelo.
 *
 * financial_transactions é a ÚNICA fonte de verdade de caixa. Quando
 * um recebimento de aluguel ou um pagamento de reparo se registra em seu
 * módulo, finanças a vincula aqui: cria A transação única para
 * essa origem (se ainda não existe) e aponta a origem para ela com
 * financial_transaction_id. Se a transação já existe, NÃO se cria
 * outra: é reutilizada e apenas se repara o vínculo de volta.
 *
 * Chaves de deduplicação (related_entity_type, related_entity_id),
 * reforçadas pelo índice único parcial da migração 012:
 *   'rent_payment'                -> rent_payments.id
 *   'repair_payment'              -> repair_payments.id
 *   'owner_settlement'            -> owner_settlements.id (repasse)
 *   'owner_settlement_commission' -> owner_settlements.id (comissão própria)
 *   'commission'                  -> commissions.id
 *
 * Dinheiro de terceiros vs. próprio:
 *   - Recebimento de aluguel: 'receivable' de terceiros (o dinheiro é do
 *     proprietário até o repasse; nunca receita própria).
 *   - Repasse ao proprietário: 'payable' de terceiros.
 *   - Comissão de administração da liquidação: 'income' próprio.
 *   - Pagamento de reparo: 'expense' próprio (quem paga é a agência; o
 *     reembolso posterior é outra movimentação).
 *   - Pagamento de comissão de corretor: 'expense' próprio.
 *
 * Estas funções não movimentam dinheiro real: apenas registram e vinculam
 * movimentações de dinheiro já realizado nos módulos de origem.
 */

/** Recebimento de aluguel com seu financial_transaction_id (extensão da 012). */
export interface RentPaymentRow extends RentPayment {
  financial_transaction_id: string | null;
}

export interface PendingRentPayment extends RentPaymentRow {
  reference_month: string | null;
  charge_due_date: string | null;
  tenant_name: string | null;
}

export interface PendingRepairPayment extends RepairPayment {
  project_title: string | null;
}

export interface PendingSettlement extends OwnerSettlement {
  owner_name: string | null;
}

export interface PendingCommission extends Commission {
  broker_name: string | null;
  rule_name: string | null;
}

export interface PendingLinks {
  rentPayments: PendingRentPayment[];
  repairPayments: PendingRepairPayment[];
  settlements: PendingSettlement[];
  commissions: PendingCommission[];
  total: number;
}

async function createLinkedTransaction(
  companyId: string,
  row: {
    account_id: string;
    category_id: string | null;
    transaction_type: FinancialTransaction['transaction_type'];
    money_type: FinancialTransaction['money_type'];
    description: string;
    value: number;
    due_date: string | null;
    paid_at: string | null;
    status: FinancialTransaction['status'];
    related_entity_type: string;
    related_entity_id: string;
    contact_id: string | null;
  },
  createdBy: string | null,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_transactions')
    .insert({
      company_id: companyId,
      account_id: row.account_id,
      category_id: row.category_id,
      transaction_type: row.transaction_type,
      money_type: row.money_type,
      description: row.description,
      value: row.value,
      due_date: row.due_date,
      paid_at: row.paid_at,
      status: row.status,
      related_entity_type: row.related_entity_type,
      related_entity_id: row.related_entity_id,
      contact_id: row.contact_id,
      currency: 'BRL',
      created_by: createdBy,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FinancialTransaction;
}

/** Recebimentos de aluguel sem vincular a finanças (vínculo pendente). */
export async function listPendingRentPayments(
  companyId: string,
): Promise<PendingRentPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_payments')
    .select('*')
    .eq('company_id', companyId)
    .is('financial_transaction_id', null)
    .order('paid_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const payments = (data ?? []) as RentPaymentRow[];
  if (payments.length === 0) return [];

  const chargeIds = [...new Set(payments.map((p) => p.rent_charge_id))];
  const rentalIds = [...new Set(payments.map((p) => p.rental_contract_id))];
  const { data: charges } = await supabase
    .from('rent_charges')
    .select('id, reference_month, due_date')
    .in('id', chargeIds);
  const { data: rentals } = await supabase
    .from('rental_contracts')
    .select('id, tenant_id')
    .in('id', rentalIds);
  const chargeById = new Map(
    ((charges ?? []) as Array<{ id: string; reference_month: string; due_date: string }>).map(
      (c) => [c.id, c],
    ),
  );
  const rentalById = new Map(
    ((rentals ?? []) as Array<{ id: string; tenant_id: string }>).map((r) => [r.id, r]),
  );
  const tenantIds = [
    ...new Set(
      [...rentalById.values()].map((r) => r.tenant_id).filter((id): id is string => Boolean(id)),
    ),
  ];
  let contactById = new Map<string, { id: string; full_name: string }>();
  if (tenantIds.length > 0) {
    const { data: contacts } = await supabase
      .from('contacts')
      .select('id, full_name')
      .in('id', tenantIds);
    contactById = new Map(
      ((contacts ?? []) as Array<{ id: string; full_name: string }>).map((c) => [c.id, c]),
    );
  }

  return payments.map((payment) => {
    const charge = chargeById.get(payment.rent_charge_id);
    const rental = rentalById.get(payment.rental_contract_id);
    return {
      ...payment,
      reference_month: charge?.reference_month ?? null,
      charge_due_date: charge?.due_date ?? null,
      tenant_name: rental ? (contactById.get(rental.tenant_id)?.full_name ?? null) : null,
    };
  });
}

/** Pagamentos de reparo sem vincular a finanças (vínculo pendente). */
export async function listPendingRepairPayments(
  companyId: string,
): Promise<PendingRepairPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_payments')
    .select('*')
    .eq('company_id', companyId)
    .is('financial_transaction_id', null)
    .order('paid_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const payments = (data ?? []) as RepairPayment[];
  if (payments.length === 0) return [];

  const projectIds = [...new Set(payments.map((p) => p.repair_project_id))];
  const { data: projects } = await supabase
    .from('repair_projects')
    .select('id, title')
    .in('id', projectIds);
  const projectById = new Map(
    ((projects ?? []) as Array<{ id: string; title: string }>).map((p) => [p.id, p]),
  );
  return payments.map((payment) => ({
    ...payment,
    project_title: projectById.get(payment.repair_project_id)?.title ?? null,
  }));
}

/** Liquidações sem vincular a finanças (repasse pendente). */
export async function listPendingSettlements(
  companyId: string,
): Promise<PendingSettlement[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('owner_settlements')
    .select('*')
    .eq('company_id', companyId)
    .is('financial_transaction_id', null)
    .order('reference_month', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const settlements = (data ?? []) as OwnerSettlement[];
  if (settlements.length === 0) return [];

  const ownerIds = [...new Set(settlements.map((s) => s.owner_id))];
  const { data: contacts } = await supabase
    .from('contacts')
    .select('id, full_name')
    .in('id', ownerIds);
  const contactById = new Map(
    ((contacts ?? []) as Array<{ id: string; full_name: string }>).map((c) => [c.id, c]),
  );
  return settlements.map((settlement) => ({
    ...settlement,
    owner_name: contactById.get(settlement.owner_id)?.full_name ?? null,
  }));
}

/** Comissões pagas sem vincular a finanças (vínculo pendente). */
export async function listPendingCommissions(
  companyId: string,
): Promise<PendingCommission[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('commissions')
    .select('*')
    .eq('company_id', companyId)
    .eq('status', 'paid')
    .is('financial_transaction_id', null)
    .order('paid_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const commissions = (data ?? []) as Commission[];
  if (commissions.length === 0) return [];

  const brokerIds = [...new Set(commissions.map((c) => c.broker_id))];
  const ruleIds = [
    ...new Set(
      commissions.map((c) => c.commission_rule_id).filter((id): id is string => id !== null),
    ),
  ];
  const { data: brokers } = await supabase
    .from('brokers')
    .select('id, user_id')
    .in('id', brokerIds);
  const brokerById = new Map(
    ((brokers ?? []) as Array<{ id: string; user_id: string }>).map((b) => [b.id, b]),
  );
  const userIds = [...new Set([...brokerById.values()].map((b) => b.user_id))];
  let profileById = new Map<string, { id: string; full_name: string }>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds);
    profileById = new Map(
      ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
    );
  }
  let ruleById = new Map<string, { id: string; name: string }>();
  if (ruleIds.length > 0) {
    const { data: rules } = await supabase
      .from('commission_rules')
      .select('id, name')
      .in('id', ruleIds);
    ruleById = new Map(
      ((rules ?? []) as Array<{ id: string; name: string }>).map((r) => [r.id, r]),
    );
  }
  return commissions.map((commission) => {
    const broker = brokerById.get(commission.broker_id);
    return {
      ...commission,
      broker_name: broker ? (profileById.get(broker.user_id)?.full_name ?? null) : null,
      rule_name: commission.commission_rule_id
        ? (ruleById.get(commission.commission_rule_id)?.name ?? null)
        : null,
    };
  });
}

/** Todos os vínculos pendentes de conciliação, com seu total. */
export async function listPendingLinks(companyId: string): Promise<PendingLinks> {
  const [rentPayments, repairPayments, settlements, commissions] = await Promise.all([
    listPendingRentPayments(companyId),
    listPendingRepairPayments(companyId),
    listPendingSettlements(companyId),
    listPendingCommissions(companyId),
  ]);
  return {
    rentPayments,
    repairPayments,
    settlements,
    commissions,
    total:
      rentPayments.length + repairPayments.length + settlements.length + commissions.length,
  };
}

export interface LinkOptions {
  accountId: string;
  /** Categoria da movimentação principal (recebimento, gasto ou repasse). */
  categoryId?: string | null;
  /** Categoria da comissão própria (apenas liquidações). */
  commissionCategoryId?: string | null;
  createdBy?: string | null;
}

/**
 * Vincula um recebimento de aluguel a finanças. Cria UMA transação
 * 'receivable' de terceiros pelo valor recebido (se ainda não existe
 * para esse recebimento) e aponta o recebimento para ela. Se o recebimento já tem
 * transação, a reutiliza sem criar outra.
 */
export async function linkRentPayment(
  companyId: string,
  payment: PendingRentPayment,
  options: LinkOptions,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  if (payment.financial_transaction_id) {
    const existing = await findTransactionBySource(
      companyId,
      DEDUP_ENTITY_TYPES.rentPayment,
      payment.id,
    );
    if (existing) return existing;
    const { data, error } = await supabase
      .from('financial_transactions')
      .select('*')
      .eq('company_id', companyId)
      .eq('id', payment.financial_transaction_id)
      .maybeSingle();
    if (error) throw new Error(errorMessage(error));
    if (data) return data as FinancialTransaction;
  }

  const existing = await findTransactionBySource(
    companyId,
    DEDUP_ENTITY_TYPES.rentPayment,
    payment.id,
  );
  if (existing) {
    await supabase
      .from('rent_payments')
      .update({ financial_transaction_id: existing.id })
      .eq('company_id', companyId)
      .eq('id', payment.id);
    return existing;
  }

  const transaction = await createLinkedTransaction(
    companyId,
    {
      account_id: options.accountId,
      category_id: options.categoryId ?? null,
      transaction_type: 'receivable',
      money_type: 'third_party',
      description: `Recebimento de aluguel${payment.reference_month ? ` — ${payment.reference_month}` : ''}${payment.tenant_name ? ` (${payment.tenant_name})` : ''}`,
      value: payment.value,
      due_date: payment.charge_due_date,
      paid_at: payment.paid_at,
      status: 'paid',
      related_entity_type: DEDUP_ENTITY_TYPES.rentPayment,
      related_entity_id: payment.id,
      contact_id: null,
    },
    options.createdBy ?? null,
  );

  const { error: linkError } = await supabase
    .from('rent_payments')
    .update({ financial_transaction_id: transaction.id })
    .eq('company_id', companyId)
    .eq('id', payment.id);
  if (linkError) throw new Error(errorMessage(linkError));
  return transaction;
}

/**
 * Vincula um pagamento de reparo a finanças. Cria UMA transação
 * 'expense' própria pelo valor pago (se ainda não existe para esse
 * pago) e aponta o pago para ela.
 */
export async function linkRepairPayment(
  companyId: string,
  payment: PendingRepairPayment,
  options: LinkOptions,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  if (payment.financial_transaction_id) {
    const existing = await findTransactionBySource(
      companyId,
      DEDUP_ENTITY_TYPES.repairPayment,
      payment.id,
    );
    if (existing) return existing;
  }

  const existing = await findTransactionBySource(
    companyId,
    DEDUP_ENTITY_TYPES.repairPayment,
    payment.id,
  );
  if (existing) {
    await supabase
      .from('repair_payments')
      .update({ financial_transaction_id: existing.id })
      .eq('company_id', companyId)
      .eq('id', payment.id);
    return existing;
  }

  const transaction = await createLinkedTransaction(
    companyId,
    {
      account_id: options.accountId,
      category_id: options.categoryId ?? null,
      transaction_type: 'expense',
      money_type: 'own',
      description: `Pagamento de reparo${payment.project_title ? ` — ${payment.project_title}` : ''}`,
      value: payment.value,
      due_date: null,
      paid_at: payment.paid_at,
      status: 'paid',
      related_entity_type: DEDUP_ENTITY_TYPES.repairPayment,
      related_entity_id: payment.id,
      contact_id: null,
    },
    options.createdBy ?? null,
  );

  const { error: linkError } = await supabase
    .from('repair_payments')
    .update({ financial_transaction_id: transaction.id })
    .eq('company_id', companyId)
    .eq('id', payment.id);
  if (linkError) throw new Error(errorMessage(linkError));
  return transaction;
}

export interface SettlementLinkResult {
  /** Transação do repasse (payable de terceiros). */
  repasse: FinancialTransaction;
  /** Transação da comissão própria, ou null se a comissão é 0 ou já existia sem ser criada agora. */
  commission: FinancialTransaction | null;
}

/**
 * Vincula uma liquidação a finanças. Cria o repasse ('payable' de
 * terceiros pelo líquido a transferir) y, se a comissão é maior que
 * 0, a comissão própria ('income'). Ambas são deduplicadas por sua chave
 * própria. A liquidação aponta ao repasse com
 * financial_transaction_id; a comissão é encontrada pela sua chave
 * 'owner_settlement_commission'.
 */
export async function linkOwnerSettlement(
  companyId: string,
  settlement: PendingSettlement,
  options: LinkOptions,
): Promise<SettlementLinkResult> {
  const supabase = requireSupabase();

  let repasse = await findTransactionBySource(
    companyId,
    DEDUP_ENTITY_TYPES.ownerSettlement,
    settlement.id,
  );
  if (!repasse) {
    const isPaid = settlement.status === 'paid';
    repasse = await createLinkedTransaction(
      companyId,
      {
        account_id: options.accountId,
        category_id: options.categoryId ?? null,
        transaction_type: 'payable',
        money_type: 'third_party',
        description: `Repasse ao proprietário — liquidação ${settlement.reference_month}${settlement.owner_name ? ` (${settlement.owner_name})` : ''}`,
        value: settlement.net_value,
        due_date: settlement.transfer_date,
        paid_at: isPaid && settlement.transfer_date ? `${settlement.transfer_date}T12:00:00Z` : null,
        status: isPaid ? 'paid' : settlement.status === 'partially_paid' ? 'partially_paid' : 'pending',
        related_entity_type: DEDUP_ENTITY_TYPES.ownerSettlement,
        related_entity_id: settlement.id,
        contact_id: settlement.owner_id,
      },
      options.createdBy ?? null,
    );
  }

  const { error: linkError } = await supabase
    .from('owner_settlements')
    .update({ financial_transaction_id: repasse.id })
    .eq('company_id', companyId)
    .eq('id', settlement.id);
  if (linkError) throw new Error(errorMessage(linkError));

  let commission: FinancialTransaction | null = null;
  if (settlement.commission_value > 0) {
    commission = await findTransactionBySource(
      companyId,
      DEDUP_ENTITY_TYPES.ownerSettlementCommission,
      settlement.id,
    );
    if (!commission) {
      const isPaid = settlement.status === 'paid';
      commission = await createLinkedTransaction(
        companyId,
        {
          account_id: options.accountId,
          category_id: options.commissionCategoryId ?? null,
          transaction_type: 'income',
          money_type: 'own',
          description: `Comissão de administração — liquidação ${settlement.reference_month}`,
          value: settlement.commission_value,
          due_date: settlement.transfer_date,
          paid_at:
            isPaid && settlement.transfer_date ? `${settlement.transfer_date}T12:00:00Z` : null,
          status: isPaid
            ? 'paid'
            : settlement.status === 'partially_paid'
              ? 'partially_paid'
              : 'pending',
          related_entity_type: DEDUP_ENTITY_TYPES.ownerSettlementCommission,
          related_entity_id: settlement.id,
          contact_id: settlement.owner_id,
        },
        options.createdBy ?? null,
      );
    }
  }

  return { repasse, commission };
}

/**
 * Vincula o pagamento de uma comissão de corretor a finanças. Cria UMA
 * transação 'expense' própria pelo valor da comissão (se ainda
 * não existe para essa comissão) e aponta a comissão para ela.
 */
export async function linkCommission(
  companyId: string,
  commission: PendingCommission,
  options: LinkOptions,
): Promise<FinancialTransaction> {
  const supabase = requireSupabase();
  if (commission.financial_transaction_id) {
    const existing = await findTransactionBySource(
      companyId,
      DEDUP_ENTITY_TYPES.commission,
      commission.id,
    );
    if (existing) return existing;
  }

  const existing = await findTransactionBySource(
    companyId,
    DEDUP_ENTITY_TYPES.commission,
    commission.id,
  );
  if (existing) {
    await supabase
      .from('commissions')
      .update({ financial_transaction_id: existing.id })
      .eq('company_id', companyId)
      .eq('id', commission.id);
    return existing;
  }

  const isPaid = commission.status === 'paid';
  const transaction = await createLinkedTransaction(
    companyId,
    {
      account_id: options.accountId,
      category_id: options.categoryId ?? null,
      transaction_type: 'expense',
      money_type: 'own',
      description: `Pagamento de comissão${commission.rule_name ? ` — ${commission.rule_name}` : ''}${commission.broker_name ? ` (${commission.broker_name})` : ''}`,
      value: commission.value,
      due_date: null,
      paid_at: isPaid && commission.paid_at ? commission.paid_at : null,
      status: isPaid ? 'paid' : 'pending',
      related_entity_type: DEDUP_ENTITY_TYPES.commission,
      related_entity_id: commission.id,
      contact_id: null,
    },
    options.createdBy ?? null,
  );

  const { error: linkError } = await supabase
    .from('commissions')
    .update({ financial_transaction_id: transaction.id })
    .eq('company_id', companyId)
    .eq('id', commission.id);
  if (linkError) throw new Error(errorMessage(linkError));
  return transaction;
}
