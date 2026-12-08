import { describe, expect, it } from 'vitest';
import {
  reimbursementAgreementSchema,
  reimbursementSchema,
  repairItemSchema,
  repairProjectSchema,
  repairQuoteSchema,
} from '@/features/reparaciones/validation';

describe('repairProjectSchema', () => {
  const valid = {
    property_id: '11111111-1111-4111-8111-111111111111',
    owner_id: null,
    rental_contract_id: null,
    title: 'Reparación del techo',
    description: null,
    kind: 'repair' as const,
    estimated_value: 1000,
    start_date: null,
    end_date: null,
  };

  it('acepta un proyecto válido (reparación o inversión)', () => {
    expect(repairProjectSchema.safeParse(valid).success).toBe(true);
    expect(repairProjectSchema.safeParse({ ...valid, kind: 'investment' }).success).toBe(true);
  });

  it('exige inmueble y título', () => {
    expect(repairProjectSchema.safeParse({ ...valid, property_id: '' }).success).toBe(false);
    expect(repairProjectSchema.safeParse({ ...valid, title: 'ab' }).success).toBe(false);
  });

  it('rechaza valor estimado negativo y fin anterior al inicio', () => {
    expect(repairProjectSchema.safeParse({ ...valid, estimated_value: -1 }).success).toBe(false);
    expect(
      repairProjectSchema.safeParse({ ...valid, start_date: '2026-03-01', end_date: '2026-02-01' })
        .success,
    ).toBe(false);
  });
});

describe('repairItemSchema', () => {
  it('exige descripción y cantidad mayor que 0', () => {
    expect(
      repairItemSchema.safeParse({
        description: 'Pintura',
        quantity: 1,
        unit_value: 800,
        supplier_id: null,
      }).success,
    ).toBe(true);
    expect(
      repairItemSchema.safeParse({
        description: 'Pintura',
        quantity: 0,
        unit_value: 800,
        supplier_id: null,
      }).success,
    ).toBe(false);
    expect(
      repairItemSchema.safeParse({
        description: 'Pintura',
        quantity: 1,
        unit_value: -5,
        supplier_id: null,
      }).success,
    ).toBe(false);
  });
});

describe('repairQuoteSchema', () => {
  it('exige valor mayor que 0', () => {
    expect(
      repairQuoteSchema.safeParse({
        supplier_id: null,
        value: 1200,
        valid_until: null,
        notes: null,
      }).success,
    ).toBe(true);
    expect(
      repairQuoteSchema.safeParse({ supplier_id: null, value: 0, valid_until: null, notes: null })
        .success,
    ).toBe(false);
  });
});

describe('reimbursementAgreementSchema', () => {
  it('exige destinatario y valor mayor que 0', () => {
    expect(
      reimbursementAgreementSchema.safeParse({
        rental_contract_id: null,
        recipient_id: '22222222-2222-4222-8222-222222222222',
        invested_value: 1200,
        expected_recovery_date: '2026-06-30',
        terms: null,
      }).success,
    ).toBe(true);
    expect(
      reimbursementAgreementSchema.safeParse({
        rental_contract_id: null,
        recipient_id: '',
        invested_value: 1200,
        expected_recovery_date: null,
        terms: null,
      }).success,
    ).toBe(false);
    expect(
      reimbursementAgreementSchema.safeParse({
        rental_contract_id: null,
        recipient_id: '22222222-2222-4222-8222-222222222222',
        invested_value: 0,
        expected_recovery_date: null,
        terms: null,
      }).success,
    ).toBe(false);
  });
});

describe('reimbursementSchema', () => {
  it('exige un monto mayor que 0', () => {
    expect(reimbursementSchema.safeParse({ amount: 500 }).success).toBe(true);
    expect(reimbursementSchema.safeParse({ amount: 0 }).success).toBe(false);
    expect(reimbursementSchema.safeParse({ amount: -100 }).success).toBe(false);
  });
});
