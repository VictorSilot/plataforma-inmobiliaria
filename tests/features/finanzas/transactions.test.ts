import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  cancelTransaction,
  createTransaction,
  findTransactionBySource,
  markTransactionAsPaid,
} from '@/features/finanzas/services/transactions';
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
    category_id: 'cat-servicios',
    transaction_type: 'expense',
    money_type: 'own',
    description: 'Energia elétrica do escritório',
    value: 350,
    due_date: '2026-11-30',
    paid_at: null,
    status: 'pending',
    related_entity_type: null,
    related_entity_id: null,
    contact_id: null,
    currency: 'BRL',
    created_by: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('createTransaction', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('registra a movimentação manual com sua empresa, conta, tipo e dinheiro, sem origem vinculado', async () => {
    const created = transaction({ status: 'pending' });
    mock.results.set('financial_transactions', { single: { data: created, error: null } });

    const result = await createTransaction(COMPANY_ID, {
      account_id: 'acc-banco',
      category_id: 'cat-servicios',
      transaction_type: 'expense',
      money_type: 'own',
      description: 'Energia elétrica do escritório',
      value: 350,
      due_date: '2026-11-30',
      paid_at: null,
      status: 'pending',
      contact_id: null,
    }, null);

    expect(result).toEqual(created);
    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    expect(inserts).toHaveLength(1);
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.company_id).toBe(COMPANY_ID);
    expect(row.account_id).toBe('acc-banco');
    expect(row.transaction_type).toBe('expense');
    expect(row.money_type).toBe('own');
    expect(row.value).toBe(350);
    expect(row.status).toBe('pending');
    expect(row.related_entity_type).toBeNull();
    expect(row.related_entity_id).toBeNull();
    expect(row.currency).toBe('BRL');
  });

  it('uma movimentação paga sem data de pagamento usa a data de hoje', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const created = transaction({ status: 'paid', paid_at: `${today}T12:00:00Z` });
    mock.results.set('financial_transactions', { single: { data: created, error: null } });

    await createTransaction(COMPANY_ID, {
      account_id: 'acc-caja',
      category_id: null,
      transaction_type: 'expense',
      money_type: 'own',
      description: 'Material de escritório',
      value: 120,
      due_date: '2026-02-05',
      paid_at: null,
      status: 'paid',
      contact_id: null,
    }, null);

    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.status).toBe('paid');
    expect(String(row.paid_at)).toContain(today);
  });

  it('uma movimentação pendente não leva data de pagamento', async () => {
    const created = transaction({ status: 'pending', paid_at: null });
    mock.results.set('financial_transactions', { single: { data: created, error: null } });

    await createTransaction(COMPANY_ID, {
      account_id: 'acc-banco',
      category_id: null,
      transaction_type: 'receivable',
      money_type: 'third_party',
      description: 'Saldo pendente do aluguel de fevereiro',
      value: 1000,
      due_date: '2026-02-10',
      paid_at: null,
      status: 'pending',
      contact_id: null,
    }, null);

    const inserts = callsTo(mock, 'financial_transactions', 'insert');
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.paid_at).toBeNull();
    expect(row.money_type).toBe('third_party');
  });
});

describe('findTransactionBySource', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('busca pela chave de deduplicação (tipo + id da origem)', async () => {
    const existing = transaction({ id: 'tx-rent', related_entity_type: 'rent_payment', related_entity_id: 'pay-1' });
    mock.results.set('financial_transactions', { maybeSingle: { data: existing, error: null } });

    const found = await findTransactionBySource(COMPANY_ID, 'rent_payment', 'pay-1');
    expect(found).toEqual(existing);
    const eqCalls = callsTo(mock, 'financial_transactions', 'eq');
    expect(eqCalls.map((c) => c.args)).toContainEqual(['company_id', COMPANY_ID]);
    expect(eqCalls.map((c) => c.args)).toContainEqual(['related_entity_type', 'rent_payment']);
    expect(eqCalls.map((c) => c.args)).toContainEqual(['related_entity_id', 'pay-1']);
  });

  it('retorna null quando a origem ainda não tem transação', async () => {
    mock.results.set('financial_transactions', { maybeSingle: { data: null, error: null } });
    const found = await findTransactionBySource(COMPANY_ID, 'rent_payment', 'pay-inexistente');
    expect(found).toBeNull();
  });
});

describe('markTransactionAsPaid', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('marca um pendente como pago com a data informada', async () => {
    const pending = transaction({ status: 'pending', paid_at: null });
    const paid = transaction({ status: 'paid', paid_at: '2026-12-08T12:00:00Z' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: pending, error: null },
      single: { data: paid, error: null },
    });

    const result = await markTransactionAsPaid(COMPANY_ID, 'tx-1', '2026-12-08');
    expect(result.status).toBe('paid');
    const updates = callsTo(mock, 'financial_transactions', 'update');
    expect(updates).toHaveLength(1);
    const row = updates[0].args[0] as Record<string, unknown>;
    expect(row.status).toBe('paid');
    expect(String(row.paid_at)).toContain('2026-12-08');
  });

  it('rejeita marcar como pago uma movimentação já pago', async () => {
    const paid = transaction({ status: 'paid', paid_at: '2026-12-08T12:00:00Z' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: paid, error: null },
    });
    await expect(markTransactionAsPaid(COMPANY_ID, 'tx-1', '2026-12-08')).rejects.toThrow(
      'já está marcada como paga',
    );
    expect(callsTo(mock, 'financial_transactions', 'update')).toHaveLength(0);
  });

  it('rejeita marcar como pago uma movimentação cancelada', async () => {
    const cancelled = transaction({ status: 'cancelled' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: cancelled, error: null },
    });
    await expect(markTransactionAsPaid(COMPANY_ID, 'tx-1', '2026-12-08')).rejects.toThrow(
      'cancelada',
    );
  });
});

describe('cancelTransaction', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('cancela um pendente sem apagá-lo (status cancelled)', async () => {
    const pending = transaction({ status: 'pending' });
    const cancelled = transaction({ status: 'cancelled' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: pending, error: null },
      single: { data: cancelled, error: null },
    });

    const result = await cancelTransaction(COMPANY_ID, 'tx-1');
    expect(result.status).toBe('cancelled');
    const updates = callsTo(mock, 'financial_transactions', 'update');
    expect((updates[0].args[0] as Record<string, unknown>).status).toBe('cancelled');
  });

  it('rejeita cancelar uma movimentação já pago (se corrige com um ajuste, não apagando-a)', async () => {
    const paid = transaction({ status: 'paid', paid_at: '2026-12-08T12:00:00Z' });
    mock.results.set('financial_transactions', {
      maybeSingle: { data: paid, error: null },
    });
    await expect(cancelTransaction(COMPANY_ID, 'tx-1')).rejects.toThrow('não é cancelada');
    expect(callsTo(mock, 'financial_transactions', 'update')).toHaveLength(0);
  });
});
