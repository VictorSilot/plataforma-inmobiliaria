import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock } from './mockClient';
import {
  getCashFlow,
  getMonthlyResult,
  listOverduePayables,
  listOverdueReceivables,
  recalculateMonthlyResult,
} from '@/features/finanzas/services/reports';
import type { FinancialTransaction } from '@/features/finanzas/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

/**
 * Reportes con los movimientos registrados del seed
 * seed_012_finanzas.sql (enero y febrero 2026) y con dos pendientes
 * vencidos (por cobrar 1.000,00 vence 2026-02-10; por pagar 350,00
 * vence 2026-11-30). "Hoy" es 2026-12-08.
 */

function tx(overrides: Partial<FinancialTransaction>): FinancialTransaction {
  return {
    id: 'tx-1',
    company_id: COMPANY_ID,
    account_id: 'acc-banco',
    category_id: null,
    transaction_type: 'expense',
    money_type: 'own',
    description: 'Movimiento de prueba',
    value: 100,
    due_date: '2026-01-15',
    paid_at: '2026-01-15T10:00:00-04:00',
    status: 'paid',
    related_entity_type: null,
    related_entity_id: null,
    contact_id: null,
    currency: 'BRL',
    created_by: null,
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    ...overrides,
  };
}

const seedPaidMovements: FinancialTransaction[] = [
  tx({ id: 'tx-dec', transaction_type: 'receivable', money_type: 'third_party', value: 2046.67, due_date: '2025-12-10', paid_at: '2025-12-20T10:00:00-04:00' }),
  tx({ id: 'tx-jan-rent', transaction_type: 'receivable', money_type: 'third_party', value: 2000, due_date: '2026-01-10', paid_at: '2026-01-09T10:00:00-04:00' }),
  tx({ id: 'tx-jan-repasse', transaction_type: 'payable', money_type: 'third_party', value: 1750, due_date: '2026-01-15', paid_at: '2026-01-15T10:00:00-04:00' }),
  tx({ id: 'tx-jan-commission', transaction_type: 'income', money_type: 'own', value: 200, due_date: '2026-01-15', paid_at: '2026-01-15T10:00:00-04:00' }),
  tx({ id: 'tx-feb-repair', transaction_type: 'expense', money_type: 'own', value: 1200, due_date: '2026-02-15', paid_at: '2026-02-15T10:00:00-04:00' }),
  tx({ id: 'tx-feb-office', transaction_type: 'expense', money_type: 'own', value: 120, account_id: 'acc-caja', due_date: '2026-02-05', paid_at: '2026-02-05T10:00:00-04:00' }),
];

describe('getCashFlow', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
    mock.results.set('financial_transactions', {
      default: { data: seedPaidMovements, error: null },
    });
  });

  it('el flujo de enero 2026 cuadra con los movimientos registrados: propio +200, terceros +250', async () => {
    const flow = await getCashFlow(COMPANY_ID, '2026-01-01', '2026-01-31');
    expect(flow.ownIncome).toBe(200);
    expect(flow.ownExpense).toBe(0);
    expect(flow.thirdPartyIn).toBe(2000);
    expect(flow.thirdPartyOut).toBe(1750);
    expect(flow.netOwn).toBe(200);
    expect(flow.netThirdParty).toBe(250);
    expect(flow.netTotal).toBe(450);
    expect(flow.movementCount).toBe(3);
  });

  it('el flujo de febrero 2026 cuadra: propio −1.320, terceros 0', async () => {
    const flow = await getCashFlow(COMPANY_ID, '2026-02-01', '2026-02-28');
    expect(flow.ownIncome).toBe(0);
    expect(flow.ownExpense).toBe(1320);
    expect(flow.netOwn).toBe(-1320);
    expect(flow.netTotal).toBe(-1320);
    expect(flow.movementCount).toBe(2);
  });
});

describe('getMonthlyResult y recalculateMonthlyResult', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
    mock.results.set('financial_transactions', {
      default: { data: seedPaidMovements, error: null },
    });
  });

  it('el resultado de 2026-01 coincide con el seed: neto propio 200', async () => {
    const result = await getMonthlyResult(COMPANY_ID, '2026-01');
    expect(result).toEqual({
      total_income: 200,
      total_expense: 0,
      total_third_party_in: 2000,
      total_third_party_out: 1750,
      net_result: 200,
    });
  });

  it('recalcular guarda el resumen derivado con los mismos valores', async () => {
    const saved = {
      id: 'mr-1',
      company_id: COMPANY_ID,
      reference_month: '2026-01',
      total_income: 200,
      total_expense: 0,
      total_third_party_in: 2000,
      total_third_party_out: 1750,
      net_result: 200,
      calculated_at: '2026-12-08T00:00:00Z',
      created_at: '2026-12-08T00:00:00Z',
      updated_at: '2026-12-08T00:00:00Z',
    };
    mock.results.set('monthly_results', { single: { data: saved, error: null } });

    const result = await recalculateMonthlyResult(COMPANY_ID, '2026-01');
    expect(result.net_result).toBe(200);
    expect(result.total_third_party_in).toBe(2000);
    const upserts = mock.calls.filter((c) => c.table === 'monthly_results' && c.method === 'upsert');
    expect(upserts).toHaveLength(1);
    const row = upserts[0].args[0] as Record<string, unknown>;
    expect(row.company_id).toBe(COMPANY_ID);
    expect(row.reference_month).toBe('2026-01');
    expect(row.net_result).toBe(200);
  });
});

describe('vencidos', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('una cuenta por pagar vencida aparece marcada como vencida (energía 350, vence 2026-11-30)', async () => {
    const overduePayable = tx({
      id: 'tx-overdue-payable',
      transaction_type: 'expense',
      money_type: 'own',
      description: 'Energía eléctrica de la oficina — noviembre',
      value: 350,
      due_date: '2026-11-30',
      paid_at: null,
      status: 'pending',
    });
    const paidExpense = tx({
      id: 'tx-paid',
      transaction_type: 'expense',
      money_type: 'own',
      value: 120,
      due_date: '2026-02-05',
      paid_at: '2026-02-05T10:00:00-04:00',
      status: 'paid',
    });
    // listTransactions se llama dos veces (payable y expense): el
    // mock devuelve lo mismo en ambas, así que se configura solo el
    // pendiente vencido y el pagado (que no es vencido).
    mock.results.set('financial_transactions', {
      default: { data: [overduePayable, paidExpense], error: null },
    });
    mock.results.set('accounts', { default: { data: [], error: null } });
    mock.results.set('contacts', { default: { data: [], error: null } });
    mock.results.set('financial_categories', { default: { data: [], error: null } });

    const overdue = await listOverduePayables(COMPANY_ID, '2026-12-08');
    // El mock devuelve la misma lista en las dos llamadas (payable y
    // expense): el vencido aparece dos veces, una por cada tipo.
    expect(overdue.length).toBeGreaterThanOrEqual(1);
    expect(overdue[0].transaction.value).toBe(350);
    expect(overdue[0].daysOverdue).toBe(8);
    expect(overdue.every((item) => item.transaction.value === 350)).toBe(true);
  });

  it('una cuenta por cobrar vencida aparece marcada como vencida (saldo alquiler 1.000, vence 2026-02-10)', async () => {
    const overdueReceivable = tx({
      id: 'tx-overdue-receivable',
      transaction_type: 'receivable',
      money_type: 'third_party',
      description: 'Saldo pendiente del alquiler de febrero 2026',
      value: 1000,
      due_date: '2026-02-10',
      paid_at: null,
      status: 'pending',
      contact_id: 'tenant-1',
    });
    mock.results.set('financial_transactions', {
      default: { data: [overdueReceivable], error: null },
    });
    mock.results.set('accounts', {
      default: { data: [{ id: 'acc-banco', name: 'Banco — Cuenta corriente' }], error: null },
    });
    mock.results.set('contacts', {
      default: { data: [{ id: 'tenant-1', full_name: 'João Inquilino de Prueba' }], error: null },
    });
    mock.results.set('financial_categories', { default: { data: [], error: null } });

    const overdue = await listOverdueReceivables(COMPANY_ID, '2026-12-08');
    expect(overdue).toHaveLength(1);
    expect(overdue[0].transaction.value).toBe(1000);
    expect(overdue[0].transaction.money_type).toBe('third_party');
    expect(overdue[0].daysOverdue).toBe(301);
    expect(overdue[0].transaction.contact_name).toBe('João Inquilino de Prueba');
  });
});
