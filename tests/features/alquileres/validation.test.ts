import { describe, expect, it } from 'vitest';
import {
  commissionRuleSchema,
  paymentCorrectionSchema,
  paymentSchema,
  rentalContractSchema,
  settlementSchema,
} from '@/features/alquileres/validation';

/**
 * Validação de formulários de locações (Etapa 7, RHF + Zod).
 *
 * O importante aqui: nenhum campo financeiro tem valor padrão.
 * A comissão, a multa e os juros são opcionais (null se não forem
 * definidos) e a porcentagem de uma regra de comissão é obrigatória.
 */

const BASE_RENTAL = {
  property_id: '11111111-1111-4111-8111-111111111111',
  owner_id: '22222222-2222-4222-8222-222222222222',
  tenant_id: '33333333-3333-4333-8333-333333333333',
  broker_id: null,
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  monthly_value: 2000,
  due_day: 10,
  guarantee_type: 'deposit' as const,
  guarantee_details: null,
  admin_commission_percent: null,
  adjustment_index: null,
  adjustment_period_months: null,
  fine_percent: null,
  interest_percent_monthly: null,
  status: 'active' as const,
};

describe('rentalContractSchema', () => {
  it('aceita um contrato sem comissão nem regra de mora (tudo opcional)', () => {
    const result = rentalContractSchema.safeParse(BASE_RENTAL);
    expect(result.success).toBe(true);
  });

  it('aceita um contrato com comissão e mora definidas', () => {
    const result = rentalContractSchema.safeParse({
      ...BASE_RENTAL,
      admin_commission_percent: 10,
      fine_percent: 2,
      interest_percent_monthly: 1,
    });
    expect(result.success).toBe(true);
  });

  it('rejeita fim de vigência anterior ao início', () => {
    const result = rentalContractSchema.safeParse({
      ...BASE_RENTAL,
      start_date: '2026-12-31',
      end_date: '2026-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('rejeita dia de vencimento fora de 1–31', () => {
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, due_day: 0 }).success).toBe(false);
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, due_day: 32 }).success).toBe(false);
  });

  it('rejeita valor mensal não positivo', () => {
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, monthly_value: 0 }).success).toBe(false);
  });

  it('rejeita comissão maior que 100 %', () => {
    expect(
      rentalContractSchema.safeParse({ ...BASE_RENTAL, admin_commission_percent: 101 }).success,
    ).toBe(false);
  });
});

describe('paymentSchema', () => {
  it('aceita um pagamento completo válido', () => {
    const result = paymentSchema.safeParse({
      rent_charge_id: '11111111-1111-4111-8111-111111111111',
      value: 2000,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: 'Comprovante PIX 123',
      discount_value: 0,
      duplicate_confirmed: false,
    });
    expect(result.success).toBe(true);
  });

  it('rejeita valor não positivo', () => {
    const result = paymentSchema.safeParse({
      rent_charge_id: '11111111-1111-4111-8111-111111111111',
      value: 0,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      discount_value: 0,
      duplicate_confirmed: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('paymentCorrectionSchema', () => {
  it('exige o motivo da correção (rastreabilidade)', () => {
    const result = paymentCorrectionSchema.safeParse({
      value: 1200,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      reason: '',
    });
    expect(result.success).toBe(false);
  });

  it('aceita uma correção com motivo', () => {
    const result = paymentCorrectionSchema.safeParse({
      value: 1200,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      reason: 'Valor digitado incorretamente.',
    });
    expect(result.success).toBe(true);
  });
});

describe('settlementSchema', () => {
  it('aceita o repasse de janeiro do seed (2.000,00 − 10 % − 50,00)', () => {
    const result = settlementSchema.safeParse({
      rental_contract_id: '11111111-1111-4111-8111-111111111111',
      reference_month: '2026-01',
      tenant_paid_value: 2000,
      commission_percent: 10,
      expenses_value: 50,
    });
    expect(result.success).toBe(true);
  });

  it('aceita um repasse sem comissão configurada', () => {
    const result = settlementSchema.safeParse({
      rental_contract_id: '11111111-1111-4111-8111-111111111111',
      reference_month: '2026-01',
      tenant_paid_value: 2000,
      commission_percent: null,
      expenses_value: 50,
    });
    expect(result.success).toBe(true);
  });
});

describe('commissionRuleSchema', () => {
  it('exige a porcentagem: não há valor padrão', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administração de locação',
      type: 'administration',
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(false);
  });

  it('aceita uma regra com porcentagem explícita', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administração de locação',
      type: 'administration',
      percent: 10,
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(true);
  });

  it('rejeita porcentagem maior que 100', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administração de locação',
      type: 'administration',
      percent: 150,
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(false);
  });
});
