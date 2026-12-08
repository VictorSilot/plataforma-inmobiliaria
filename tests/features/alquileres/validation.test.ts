import { describe, expect, it } from 'vitest';
import {
  commissionRuleSchema,
  paymentCorrectionSchema,
  paymentSchema,
  rentalContractSchema,
  settlementSchema,
} from '@/features/alquileres/validation';

/**
 * Validación de formularios de alquileres (Etapa 7, RHF + Zod).
 *
 * Lo importante aquí: ningún campo financiero tiene valor por defecto.
 * La comisión, la multa y el interés son opcionales (null si no se
 * definen) y el porcentaje de una regla de comisión es obligatorio.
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
  it('acepta un contrato sin comisión ni regla de mora (todo opcional)', () => {
    const result = rentalContractSchema.safeParse(BASE_RENTAL);
    expect(result.success).toBe(true);
  });

  it('acepta un contrato con comisión y mora definidas', () => {
    const result = rentalContractSchema.safeParse({
      ...BASE_RENTAL,
      admin_commission_percent: 10,
      fine_percent: 2,
      interest_percent_monthly: 1,
    });
    expect(result.success).toBe(true);
  });

  it('rechaza fin de vigencia anterior al inicio', () => {
    const result = rentalContractSchema.safeParse({
      ...BASE_RENTAL,
      start_date: '2026-12-31',
      end_date: '2026-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('rechaza día de vencimiento fuera de 1–31', () => {
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, due_day: 0 }).success).toBe(false);
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, due_day: 32 }).success).toBe(false);
  });

  it('rechaza valor mensual no positivo', () => {
    expect(rentalContractSchema.safeParse({ ...BASE_RENTAL, monthly_value: 0 }).success).toBe(false);
  });

  it('rechaza comisión mayor que 100 %', () => {
    expect(
      rentalContractSchema.safeParse({ ...BASE_RENTAL, admin_commission_percent: 101 }).success,
    ).toBe(false);
  });
});

describe('paymentSchema', () => {
  it('acepta un pago completo válido', () => {
    const result = paymentSchema.safeParse({
      rent_charge_id: '11111111-1111-4111-8111-111111111111',
      value: 2000,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: 'Comprobante PIX 123',
      discount_value: 0,
      duplicate_confirmed: false,
    });
    expect(result.success).toBe(true);
  });

  it('rechaza valor no positivo', () => {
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
  it('exige el motivo de la corrección (trazabilidad)', () => {
    const result = paymentCorrectionSchema.safeParse({
      value: 1200,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      reason: '',
    });
    expect(result.success).toBe(false);
  });

  it('acepta una corrección con motivo', () => {
    const result = paymentCorrectionSchema.safeParse({
      value: 1200,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      reason: 'Valor digitado incorrectamente.',
    });
    expect(result.success).toBe(true);
  });
});

describe('settlementSchema', () => {
  it('acepta la liquidación de enero del seed (2.000,00 − 10 % − 50,00)', () => {
    const result = settlementSchema.safeParse({
      rental_contract_id: '11111111-1111-4111-8111-111111111111',
      reference_month: '2026-01',
      tenant_paid_value: 2000,
      commission_percent: 10,
      expenses_value: 50,
    });
    expect(result.success).toBe(true);
  });

  it('acepta una liquidación sin comisión configurada', () => {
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
  it('exige el porcentaje: no hay valor por defecto', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administración de alquiler',
      type: 'administration',
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(false);
  });

  it('acepta una regla con porcentaje explícito', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administración de alquiler',
      type: 'administration',
      percent: 10,
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(true);
  });

  it('rechaza porcentaje mayor que 100', () => {
    const result = commissionRuleSchema.safeParse({
      name: 'Administración de alquiler',
      type: 'administration',
      percent: 150,
      min_value: null,
      max_value: null,
      is_active: true,
    });
    expect(result.success).toBe(false);
  });
});
