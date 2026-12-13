import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  linkCommission,
  linkOwnerSettlement,
  linkRentPayment,
  linkRepairPayment,
  type PendingCommission,
  type PendingRentPayment,
  type PendingRepairPayment,
  type PendingSettlement,
} from '@/features/finanzas/services/reconciliation';
import type { FinancialTransaction } from '@/features/finanzas/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function transaction(
  overrides: Partial<FinancialTransaction> = {},
): FinancialTransaction {
  return {
    id: 'tx-1',
    company_id: COMPANY_ID,
    account_id: 'acc-banco',
    category_id: null,
    transaction_type: 'receivable',
    money_type: 'third_party',
    description: 'Recebimento de aluguel — 2026-01',
    value: 2000,
    due_date: '2026-01-10',
    paid_at: '2026-01-09T10:00:00-04:00',
    status: 'paid',
    related_entity_type: 'rent_payment',
    related_entity_id: 'pay-1',
    contact_id: null,
    currency: 'BRL',
    created_by: null,
    created_at: '2026-01-09T00:00:00Z',
    updated_at: '2026-01-09T00:00:00Z',
    ...overrides,
  };
}

function rentPayment(overrides: Partial<PendingRentPayment> = {}): PendingRentPayment {
  return {
    id: 'pay-1',
    company_id: COMPANY_ID,
    rent_charge_id: 'charge-1',
    rental_contract_id: 'rental-1',
    paid_at: '2026-01-09T10:00:00-04:00',
    value: 2000,
    payment_method: 'pix',
    reference: null,
    received_by: null,
    created_at: '2026-01-09T00:00:00Z',
    updated_at: '2026-01-09T00:00:00Z',
    financial_transaction_id: null,
    reference_month: '2026-01',
    charge_due_date: '2026-01-10',
    tenant_name: 'João Inquilino de Teste',
    ...overrides,
  };
}

function repairPayment(overrides: Partial<PendingRepairPayment> = {}): PendingRepairPayment {
  return {
    id: 'repair-pay-1',
    company_id: COMPANY_ID,
    repair_project_id: 'project-1',
    paid_at: '2026-02-15T10:00:00-04:00',
    value: 1200,
    payment_method: 'bank_transfer',
    paid_by: null,
    receipt_storage_path: null,
    financial_transaction_id: null,
    created_at: '2026-02-15T00:00:00Z',
    updated_at: '2026-02-15T00:00:00Z',
    project_title: 'Melhoria da cozinha',
    ...overrides,
  };
}

function settlement(overrides: Partial<PendingSettlement> = {}): PendingSettlement {
  return {
    id: 'settlement-1',
    company_id: COMPANY_ID,
    rental_contract_id: 'rental-1',
    owner_id: 'owner-1',
    reference_month: '2026-01',
    tenant_paid_value: 2000,
    commission_value: 200,
    expenses_value: 50,
    net_value: 1750,
    transfer_date: '2026-01-15',
    status: 'paid',
    financial_transaction_id: null,
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    owner_name: 'Maria Proprietária de Teste',
    ...overrides,
  };
}

function commission(overrides: Partial<PendingCommission> = {}): PendingCommission {
  return {
    id: 'commission-1',
    company_id: COMPANY_ID,
    broker_id: 'broker-1',
    commission_rule_id: 'rule-1',
    source_type: 'administration',
    source_id: 'rental-1',
    base_value: 2000,
    percent: 10,
    value: 200,
    status: 'paid',
    paid_at: '2026-01-15T10:00:00-04:00',
    financial_transaction_id: null,
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    broker_name: 'Carlos Corretor',
    rule_name: 'Administração de aluguel',
    ...overrides,
  };
}

describe('linkRentPayment', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('cria UMA transação a receber de terceiros e vincula o recebimento (sem duplicar)', async () => {
    const created = transaction({ id: 'tx-rent-1' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: null, error: null },
      single: { data: created, error: null },
    });

    const result = await linkRentPayment(COMPANY_ID, rentPayment(), {
      accountId: 'acc-banco',
      categoryId: 'cat-alquiler',
    });

    expect(result).toEqual(created);
    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    expect(inserts).toHaveLength(1);
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.transaction_type).toBe('receivable');
    expect(row.money_type).toBe('third_party');
    expect(row.value).toBe(2000);
    expect(row.status).toBe('paid');
    expect(row.related_entity_type).toBe('rent_payment');
    expect(row.related_entity_id).toBe('pay-1');
    expect(row.paid_at).toBe('2026-01-09T10:00:00-04:00');

    const updates = callsTo(mock, 'rent_payments', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).financial_transaction_id).toBe(
      'tx-rent-1',
    );
  });

  it('se a transação já existe para esse recebimento, NÃO cria outra: reutiliza e repara o vínculo', async () => {
    const existing = transaction({ id: 'tx-rent-1' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: existing, error: null },
    });

    const result = await linkRentPayment(COMPANY_ID, rentPayment(), {
      accountId: 'acc-banco',
    });

    expect(result).toEqual(existing);
    expect(callsTo(mock, 'financial_transactions', 'insert')).toHaveLength(0);
    const updates = callsTo(mock, 'rent_payments', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).financial_transaction_id).toBe(
      'tx-rent-1',
    );
  });

  it('se o recebimento já tem financial_transaction_id e a transação existe, não toca nada', async () => {
    const existing = transaction({ id: 'tx-rent-1' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: existing, error: null },
    });

    const result = await linkRentPayment(
      COMPANY_ID,
      rentPayment({ financial_transaction_id: 'tx-rent-1' }),
      { accountId: 'acc-banco' },
    );

    expect(result).toEqual(existing);
    expect(callsTo(mock, 'financial_transactions', 'insert')).toHaveLength(0);
    expect(callsTo(mock, 'rent_payments', 'update')).toHaveLength(0);
  });
});

describe('linkRepairPayment', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('cria UMA transação de despesa próprio e vincula o pagamento de reparo', async () => {
    const created = transaction({
      id: 'tx-repair-1',
      transaction_type: 'expense',
      money_type: 'own',
      value: 1200,
      related_entity_type: 'repair_payment',
      related_entity_id: 'repair-pay-1',
    });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: null, error: null },
      single: { data: created, error: null },
    });

    const result = await linkRepairPayment(COMPANY_ID, repairPayment(), {
      accountId: 'acc-banco',
      categoryId: 'cat-reparacion',
    });

    expect(result).toEqual(created);
    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    expect(inserts).toHaveLength(1);
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.transaction_type).toBe('expense');
    expect(row.money_type).toBe('own');
    expect(row.value).toBe(1200);
    expect(row.related_entity_type).toBe('repair_payment');
    expect(row.related_entity_id).toBe('repair-pay-1');

    const updates = callsTo(mock, 'repair_payments', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).financial_transaction_id).toBe(
      'tx-repair-1',
    );
  });

  it('se a transação já existe para esse pagamento, NÃO cria outra', async () => {
    const existing = transaction({
      id: 'tx-repair-1',
      transaction_type: 'expense',
      money_type: 'own',
      value: 1200,
      related_entity_type: 'repair_payment',
      related_entity_id: 'repair-pay-1',
    });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: existing, error: null },
    });

    const result = await linkRepairPayment(COMPANY_ID, repairPayment(), {
      accountId: 'acc-banco',
    });
    expect(result).toEqual(existing);
    expect(callsTo(mock, 'financial_transactions', 'insert')).toHaveLength(0);
  });
});

describe('linkOwnerSettlement', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('cria o repasse (a pagar de terceiros, 1.750) e a comissão própria (receita, 200)', async () => {
    const repasse = transaction({
      id: 'tx-repasse-1',
      transaction_type: 'payable',
      money_type: 'third_party',
      value: 1750,
      related_entity_type: 'owner_settlement',
      related_entity_id: 'settlement-1',
    });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: null, error: null },
      single: { data: repasse, error: null },
    });

    const result = await linkOwnerSettlement(COMPANY_ID, settlement(), {
      accountId: 'acc-banco',
      categoryId: 'cat-repasse',
      commissionCategoryId: 'cat-comision',
    });

    expect(result.repasse).toEqual(repasse);
    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    expect(inserts).toHaveLength(2);

    const repasseRow = inserts[0].args[0] as Record<string, unknown>;
    expect(repasseRow.transaction_type).toBe('payable');
    expect(repasseRow.money_type).toBe('third_party');
    expect(repasseRow.value).toBe(1750);
    expect(repasseRow.related_entity_type).toBe('owner_settlement');
    expect(repasseRow.related_entity_id).toBe('settlement-1');

    const commissionRow = inserts[1].args[0] as Record<string, unknown>;
    expect(commissionRow.transaction_type).toBe('income');
    expect(commissionRow.money_type).toBe('own');
    expect(commissionRow.value).toBe(200);
    expect(commissionRow.related_entity_type).toBe('owner_settlement_commission');
    expect(commissionRow.related_entity_id).toBe('settlement-1');

    const updates = callsTo(mock, 'owner_settlements', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).financial_transaction_id).toBe(
      'tx-repasse-1',
    );
  });

  it('sem comissão (0), apenas cria o repasse', async () => {
    const repasse = transaction({
      id: 'tx-repasse-1',
      transaction_type: 'payable',
      money_type: 'third_party',
      value: 1800,
      related_entity_type: 'owner_settlement',
      related_entity_id: 'settlement-1',
    });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: null, error: null },
      single: { data: repasse, error: null },
    });

    const result = await linkOwnerSettlement(
      COMPANY_ID,
      settlement({ commission_value: 0, net_value: 1800 }),
      { accountId: 'acc-banco' },
    );

    expect(result.commission).toBeNull();
    expect(callsTo(mock, 'financial_transactions', 'insert')).toHaveLength(1);
  });

  it('se o repasse já existe, não cria outro nem outra comissão', async () => {
    const existingRepasse = transaction({
      id: 'tx-repasse-1',
      transaction_type: 'payable',
      money_type: 'third_party',
      value: 1750,
      related_entity_type: 'owner_settlement',
      related_entity_id: 'settlement-1',
    });
    // O mock retorna o mesmo maybeSingle para as duas buscas
    // (repasse e comissão): ambas são consideradas existentes, portanto não
    // deve haver nenhum insert.
    mock.results.set('financial_transactions', {
      maybeSingle: { data: existingRepasse, error: null },
    });

    const result = await linkOwnerSettlement(COMPANY_ID, settlement(), {
      accountId: 'acc-banco',
    });

    expect(result.repasse).toEqual(existingRepasse);
    expect(callsTo(mock, 'financial_transactions', 'insert')).toHaveLength(0);
  });
});

describe('linkCommission', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('cria UMA transação de despesa próprio pela comissão paga e a vincula', async () => {
    const created = transaction({
      id: 'tx-commission-1',
      transaction_type: 'expense',
      money_type: 'own',
      value: 200,
      related_entity_type: 'commission',
      related_entity_id: 'commission-1',
    });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: null, error: null },
      single: { data: created, error: null },
    });

    const result = await linkCommission(COMPANY_ID, commission(), {
      accountId: 'acc-banco',
    });

    expect(result).toEqual(created);
    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    expect(inserts).toHaveLength(1);
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.transaction_type).toBe('expense');
    expect(row.money_type).toBe('own');
    expect(row.value).toBe(200);
    expect(row.related_entity_type).toBe('commission');

    const updates = callsTo(mock, 'commissions', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).financial_transaction_id).toBe(
      'tx-commission-1',
    );
  });
});
