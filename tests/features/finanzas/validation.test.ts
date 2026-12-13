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
    description: 'Energia elétrica do escritório',
    value: 350,
    due_date: '2026-11-30',
    paid_at: null,
    status: 'pending' as const,
    contact_id: null,
  };

  it('aceita uma movimentação pendente válido', () => {
    expect(financialTransactionSchema.safeParse(base).success).toBe(true);
  });

  it('aceita uma movimentação paga com seu data de pagamento', () => {
    const result = financialTransactionSchema.safeParse({
      ...base,
      status: 'paid',
      paid_at: '2026-12-08',
    });
    expect(result.success).toBe(true);
  });

  it('rejeita uma movimentação paga sem data de pagamento', () => {
    const result = financialTransactionSchema.safeParse({ ...base, status: 'paid', paid_at: null });
    expect(result.success).toBe(false);
  });

  it('rejeita valor 0 ou negativo (o banco também o rejeita com CHECK)', () => {
    expect(financialTransactionSchema.safeParse({ ...base, value: 0 }).success).toBe(false);
    expect(financialTransactionSchema.safeParse({ ...base, value: -10 }).success).toBe(false);
  });

  it('rejeita descrição muito curta e conta inválida', () => {
    expect(financialTransactionSchema.safeParse({ ...base, description: 'ab' }).success).toBe(false);
    expect(financialTransactionSchema.safeParse({ ...base, account_id: 'não-uuid' }).success).toBe(false);
  });

  it('aceita dinheiro de terceiros (recebimento de aluguel)', () => {
    const result = financialTransactionSchema.safeParse({
      ...base,
      transaction_type: 'receivable',
      money_type: 'third_party',
      description: 'Recebimento de aluguel janeiro 2026',
      value: 2000,
      status: 'paid',
      paid_at: '2026-01-09',
    });
    expect(result.success).toBe(true);
  });
});

describe('accountSchema', () => {
  it('aceita uma conta válida e rejeita saldo inicial negativo', () => {
    expect(
      accountSchema.safeParse({ name: 'Caixa', type: 'cash', bank_name: null, initial_balance: 500 }).success,
    ).toBe(true);
    expect(
      accountSchema.safeParse({ name: 'Caixa', type: 'cash', bank_name: null, initial_balance: -1 }).success,
    ).toBe(false);
    expect(
      accountSchema.safeParse({ name: 'C', type: 'cash', bank_name: null, initial_balance: 0 }).success,
    ).toBe(false);
  });
});

describe('financialCategorySchema', () => {
  it('aceita uma categoria válida com ou sem superior', () => {
    expect(
      financialCategorySchema.safeParse({ name: 'Aluguel recebido', type: 'income', parent_id: null }).success,
    ).toBe(true);
    expect(
      financialCategorySchema.safeParse({
        name: 'Subcategoria',
        type: 'expense',
        parent_id: '123e4567-e89b-12d3-a456-426614174000',
      }).success,
    ).toBe(true);
  });
});

describe('reportPeriodSchema', () => {
  it('aceita um período válido e rejeita fim anterior a início', () => {
    expect(
      reportPeriodSchema.safeParse({ start_date: '2026-01-01', end_date: '2026-01-31' }).success,
    ).toBe(true);
    expect(
      reportPeriodSchema.safeParse({ start_date: '2026-02-01', end_date: '2026-01-31' }).success,
    ).toBe(false);
  });
});
