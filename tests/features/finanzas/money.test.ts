import { describe, expect, it } from 'vitest';
import {
  computeAccountBalance,
  computeCashFlow,
  computeMonthlyResult,
  daysOverdue,
  isOverdueTransaction,
  roundMoney,
  signedValue,
} from '@/features/finanzas/services/money';
import type { FinancialTransaction } from '@/features/finanzas/types';

/**
 * Matemática financiera (Etapa 12) con los números redondos del seed
 * seed_012_finanzas.sql:
 *   Banco inicial 10.000,00 · Caja inicial 500,00
 *   dic 2025: cobro alquiler +2.046,67 (terceros)
 *   ene 2026: cobro +2.000,00 (terceros), repasse −1.750,00
 *     (terceros), comisión +200,00 (propio)
 *   feb 2026: reparación −1.200,00 (propio), oficina −120,00 (propio)
 *   pendientes (no mueven caja): por cobrar 1.000,00 (vence
 *     2026-02-10), por pagar 350,00 (vence 2026-11-30).
 */

function tx(
  overrides: Partial<FinancialTransaction> & Pick<FinancialTransaction, 'transaction_type' | 'value'>,
): Pick<
  FinancialTransaction,
  'transaction_type' | 'money_type' | 'value' | 'status' | 'paid_at' | 'due_date'
> {
  return {
    money_type: 'own',
    status: 'paid',
    paid_at: '2026-01-15T10:00:00-04:00',
    due_date: '2026-01-15',
    ...overrides,
  };
}

describe('roundMoney', () => {
  it('redondea medio hacia arriba a 2 decimales (6,6667 → 6,67)', () => {
    expect(roundMoney(6.6667)).toBe(6.67);
    expect(roundMoney(2046.665)).toBe(2046.67);
    expect(roundMoney(100)).toBe(100);
  });
});

describe('signedValue', () => {
  it('ingresos y por cobrar suman; egresos y por pagar restan', () => {
    expect(signedValue({ transaction_type: 'income', value: 200 })).toBe(200);
    expect(signedValue({ transaction_type: 'receivable', value: 2000 })).toBe(2000);
    expect(signedValue({ transaction_type: 'expense', value: 1200 })).toBe(-1200);
    expect(signedValue({ transaction_type: 'payable', value: 1750 })).toBe(-1750);
  });
});

describe('computeAccountBalance', () => {
  it('saldo del Banco del seed: 10.000 + 2.046,67 + 2.000 − 1.750 + 200 − 1.200 = 11.296,67', () => {
    const balance = computeAccountBalance(10000, [
      tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2046.67, paid_at: '2025-12-20T10:00:00-04:00' }),
      tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2000, paid_at: '2026-01-09T10:00:00-04:00' }),
      tx({ transaction_type: 'payable', money_type: 'third_party', value: 1750, paid_at: '2026-01-15T10:00:00-04:00' }),
      tx({ transaction_type: 'income', money_type: 'own', value: 200, paid_at: '2026-01-15T10:00:00-04:00' }),
      tx({ transaction_type: 'expense', money_type: 'own', value: 1200, paid_at: '2026-02-15T10:00:00-04:00' }),
    ]);
    expect(balance.currentBalance).toBe(11296.67);
    expect(balance.ownBalance).toBe(9000);
    expect(balance.thirdPartyBalance).toBe(2296.67);
  });

  it('saldo de Caja del seed: 500 − 120 = 380, todo propio', () => {
    const balance = computeAccountBalance(500, [
      tx({ transaction_type: 'expense', money_type: 'own', value: 120, paid_at: '2026-02-05T10:00:00-04:00' }),
    ]);
    expect(balance.currentBalance).toBe(380);
    expect(balance.ownBalance).toBe(380);
    expect(balance.thirdPartyBalance).toBe(0);
  });

  it('los pendientes no mueven el saldo', () => {
    const balance = computeAccountBalance(1000, [
      tx({ transaction_type: 'receivable', money_type: 'third_party', value: 1000, status: 'pending', paid_at: null }),
      tx({ transaction_type: 'expense', money_type: 'own', value: 350, status: 'pending', paid_at: null }),
    ]);
    expect(balance.currentBalance).toBe(1000);
    expect(balance.ownBalance).toBe(1000);
    expect(balance.thirdPartyBalance).toBe(0);
  });

  it('saldo total del seed: 11.296,67 + 380,00 = 11.676,67 (propio 9.380,00 + terceros 2.296,67)', () => {
    const banco = computeAccountBalance(10000, [
      tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2046.67, paid_at: '2025-12-20T10:00:00-04:00' }),
      tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2000, paid_at: '2026-01-09T10:00:00-04:00' }),
      tx({ transaction_type: 'payable', money_type: 'third_party', value: 1750, paid_at: '2026-01-15T10:00:00-04:00' }),
      tx({ transaction_type: 'income', money_type: 'own', value: 200, paid_at: '2026-01-15T10:00:00-04:00' }),
      tx({ transaction_type: 'expense', money_type: 'own', value: 1200, paid_at: '2026-02-15T10:00:00-04:00' }),
    ]);
    const caja = computeAccountBalance(500, [
      tx({ transaction_type: 'expense', money_type: 'own', value: 120, paid_at: '2026-02-05T10:00:00-04:00' }),
    ]);
    expect(banco.currentBalance + caja.currentBalance).toBe(11676.67);
    expect(banco.ownBalance + caja.ownBalance).toBe(9380);
    expect(banco.thirdPartyBalance + caja.thirdPartyBalance).toBe(2296.67);
  });
});

describe('computeCashFlow', () => {
  const seedMovements = [
    tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2046.67, paid_at: '2025-12-20T10:00:00-04:00' }),
    tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2000, paid_at: '2026-01-09T10:00:00-04:00' }),
    tx({ transaction_type: 'payable', money_type: 'third_party', value: 1750, paid_at: '2026-01-15T10:00:00-04:00' }),
    tx({ transaction_type: 'income', money_type: 'own', value: 200, paid_at: '2026-01-15T10:00:00-04:00' }),
    tx({ transaction_type: 'expense', money_type: 'own', value: 1200, paid_at: '2026-02-15T10:00:00-04:00' }),
    tx({ transaction_type: 'expense', money_type: 'own', value: 120, paid_at: '2026-02-05T10:00:00-04:00' }),
    tx({ transaction_type: 'receivable', money_type: 'third_party', value: 1000, status: 'pending', paid_at: null, due_date: '2026-02-10' }),
    tx({ transaction_type: 'expense', money_type: 'own', value: 350, status: 'pending', paid_at: null, due_date: '2026-11-30' }),
  ];

  it('flujo de enero 2026 del seed: propio +200, terceros +250, total +450, 3 movimientos', () => {
    const flow = computeCashFlow(seedMovements, '2026-01-01', '2026-01-31');
    expect(flow.ownIncome).toBe(200);
    expect(flow.ownExpense).toBe(0);
    expect(flow.thirdPartyIn).toBe(2000);
    expect(flow.thirdPartyOut).toBe(1750);
    expect(flow.netOwn).toBe(200);
    expect(flow.netThirdParty).toBe(250);
    expect(flow.netTotal).toBe(450);
    expect(flow.movementCount).toBe(3);
  });

  it('flujo de febrero 2026 del seed: propio −1.320, terceros 0, 2 movimientos', () => {
    const flow = computeCashFlow(seedMovements, '2026-02-01', '2026-02-28');
    expect(flow.ownIncome).toBe(0);
    expect(flow.ownExpense).toBe(1320);
    expect(flow.thirdPartyIn).toBe(0);
    expect(flow.thirdPartyOut).toBe(0);
    expect(flow.netOwn).toBe(-1320);
    expect(flow.netTotal).toBe(-1320);
    expect(flow.movementCount).toBe(2);
  });

  it('flujo de diciembre 2025 del seed: solo terceros +2.046,67, propio 0', () => {
    const flow = computeCashFlow(seedMovements, '2025-12-01', '2025-12-31');
    expect(flow.ownIncome).toBe(0);
    expect(flow.ownExpense).toBe(0);
    expect(flow.thirdPartyIn).toBe(2046.67);
    expect(flow.netOwn).toBe(0);
    expect(flow.netTotal).toBe(2046.67);
    expect(flow.movementCount).toBe(1);
  });

  it('los pendientes no entran en el flujo aunque su vencimiento caiga en el período', () => {
    const flow = computeCashFlow(seedMovements, '2026-02-01', '2026-02-28');
    expect(flow.thirdPartyIn).toBe(0);
    expect(flow.ownExpense).toBe(1320);
  });
});

describe('computeMonthlyResult', () => {
  const seedMovements = [
    tx({ transaction_type: 'receivable', money_type: 'third_party', value: 2000, paid_at: '2026-01-09T10:00:00-04:00' }),
    tx({ transaction_type: 'payable', money_type: 'third_party', value: 1750, paid_at: '2026-01-15T10:00:00-04:00' }),
    tx({ transaction_type: 'income', money_type: 'own', value: 200, paid_at: '2026-01-15T10:00:00-04:00' }),
    tx({ transaction_type: 'expense', money_type: 'own', value: 1200, paid_at: '2026-02-15T10:00:00-04:00' }),
    tx({ transaction_type: 'expense', money_type: 'own', value: 120, paid_at: '2026-02-05T10:00:00-04:00' }),
  ];

  it('resultado de 2026-01 del seed: propio 200/0, terceros 2.000/1.750, neto 200', () => {
    const result = computeMonthlyResult(seedMovements, '2026-01');
    expect(result).toEqual({
      total_income: 200,
      total_expense: 0,
      total_third_party_in: 2000,
      total_third_party_out: 1750,
      net_result: 200,
    });
  });

  it('resultado de 2026-02 del seed: propio 0/1.320, terceros 0/0, neto −1.320', () => {
    const result = computeMonthlyResult(seedMovements, '2026-02');
    expect(result).toEqual({
      total_income: 0,
      total_expense: 1320,
      total_third_party_in: 0,
      total_third_party_out: 0,
      net_result: -1320,
    });
  });

  it('el dinero de terceros nunca forma parte del resultado propio', () => {
    const result = computeMonthlyResult(
      [tx({ transaction_type: 'receivable', money_type: 'third_party', value: 5000, paid_at: '2026-03-10T10:00:00-04:00' })],
      '2026-03',
    );
    expect(result.net_result).toBe(0);
    expect(result.total_third_party_in).toBe(5000);
  });
});

describe('isOverdueTransaction', () => {
  const today = '2026-12-08';

  it('pendiente con vencimiento pasado está vencido (energía 350, vence 2026-11-30)', () => {
    expect(
      isOverdueTransaction({ status: 'pending', due_date: '2026-11-30' }, today),
    ).toBe(true);
  });

  it('pendiente con vencimiento pasado está vencido (saldo alquiler 1.000, vence 2026-02-10)', () => {
    expect(
      isOverdueTransaction({ status: 'pending', due_date: '2026-02-10' }, today),
    ).toBe(true);
  });

  it('pendiente con vencimiento futuro no está vencido', () => {
    expect(
      isOverdueTransaction({ status: 'pending', due_date: '2026-12-31' }, today),
    ).toBe(false);
  });

  it('pagado nunca está vencido aunque su vencimiento haya pasado', () => {
    expect(
      isOverdueTransaction({ status: 'paid', due_date: '2026-02-10' }, today),
    ).toBe(false);
  });

  it('cancelado nunca está vencido', () => {
    expect(
      isOverdueTransaction({ status: 'cancelled', due_date: '2026-02-10' }, today),
    ).toBe(false);
  });

  it('status guardado overdue manda aunque no tenga vencimiento', () => {
    expect(isOverdueTransaction({ status: 'overdue', due_date: null }, today)).toBe(true);
  });
});

describe('daysOverdue', () => {
  it('del 2026-02-10 al 2026-12-08 hay 301 días', () => {
    expect(daysOverdue('2026-02-10', '2026-12-08')).toBe(301);
  });

  it('del 2026-11-30 al 2026-12-08 hay 8 días', () => {
    expect(daysOverdue('2026-11-30', '2026-12-08')).toBe(8);
  });

  it('sin vencimiento o vencimiento futuro: 0 días', () => {
    expect(daysOverdue(null, '2026-12-08')).toBe(0);
    expect(daysOverdue('2026-12-31', '2026-12-08')).toBe(0);
  });
});
