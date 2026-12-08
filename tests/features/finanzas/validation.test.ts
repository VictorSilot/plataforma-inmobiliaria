import { describe, expect, it } from 'vitest';
import {
  accountSchema,
  financialCategorySchema,
  financialTransactionSchema,
  reportPeriodSchema,
} from '@/features/finanzas/validation';

describe('financialTransactionSchema', () => {
  const base = {
    account_id: '123e4567-e89b-12d3-a456-426614174000',
    category_id: null,
    transaction_type: 'expense' as const,
    money_type: 'own' as const,
    description: 'Energía eléctrica de la oficina',
    value: 350,
    due_date: '2026-11-30',
    paid_at: null,
    status: 'pending' as const,
    contact_id: null,
  };

  it('acepta un movimiento pendiente válido', () => {
    expect(financialTransactionSchema.safeParse(base).success).toBe(true);
  });

  it('acepta un movimiento pagado con su fecha de pago', () => {
    const result = financialTransactionSchema.safeParse({
      ...base,
      status: 'paid',
      paid_at: '2026-12-08',
    });
    expect(result.success).toBe(true);
  });

  it('rechaza un movimiento pagado sin fecha de pago', () => {
    const result = financialTransactionSchema.safeParse({ ...base, status: 'paid', paid_at: null });
    expect(result.success).toBe(false);
  });

  it('rechaza valor 0 o negativo (la base también lo rechaza con CHECK)', () => {
    expect(financialTransactionSchema.safeParse({ ...base, value: 0 }).success).toBe(false);
    expect(financialTransactionSchema.safeParse({ ...base, value: -10 }).success).toBe(false);
  });

  it('rechaza descripción demasiado corta y cuenta inválida', () => {
    expect(financialTransactionSchema.safeParse({ ...base, description: 'ab' }).success).toBe(false);
    expect(financialTransactionSchema.safeParse({ ...base, account_id: 'no-uuid' }).success).toBe(false);
  });

  it('acepta dinero de terceros (cobro de alquiler)', () => {
    const result = financialTransactionSchema.safeParse({
      ...base,
      transaction_type: 'receivable',
      money_type: 'third_party',
      description: 'Cobro de alquiler enero 2026',
      value: 2000,
      status: 'paid',
      paid_at: '2026-01-09',
    });
    expect(result.success).toBe(true);
  });
});

describe('accountSchema', () => {
  it('acepta una cuenta válida y rechaza saldo inicial negativo', () => {
    expect(
      accountSchema.safeParse({ name: 'Caja', type: 'cash', bank_name: null, initial_balance: 500 }).success,
    ).toBe(true);
    expect(
      accountSchema.safeParse({ name: 'Caja', type: 'cash', bank_name: null, initial_balance: -1 }).success,
    ).toBe(false);
    expect(
      accountSchema.safeParse({ name: 'C', type: 'cash', bank_name: null, initial_balance: 0 }).success,
    ).toBe(false);
  });
});

describe('financialCategorySchema', () => {
  it('acepta una categoría válida con o sin superior', () => {
    expect(
      financialCategorySchema.safeParse({ name: 'Alquiler recibido', type: 'income', parent_id: null }).success,
    ).toBe(true);
    expect(
      financialCategorySchema.safeParse({
        name: 'Subcategoría',
        type: 'expense',
        parent_id: '123e4567-e89b-12d3-a456-426614174000',
      }).success,
    ).toBe(true);
  });
});

describe('reportPeriodSchema', () => {
  it('acepta un período válido y rechaza fin anterior a inicio', () => {
    expect(
      reportPeriodSchema.safeParse({ start_date: '2026-01-01', end_date: '2026-01-31' }).success,
    ).toBe(true);
    expect(
      reportPeriodSchema.safeParse({ start_date: '2026-02-01', end_date: '2026-01-31' }).success,
    ).toBe(false);
  });
});
