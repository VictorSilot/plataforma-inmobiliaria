import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  correctPayment,
  findDuplicatePayments,
  registerPayment,
} from '@/features/alquileres/services/payments';
import type { RentCharge, RentalContract, RentPayment } from '@/features/alquileres/types';
import { createMockFrom, type CallRecord, type TableResult } from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: (table: string) => mockFrom(table) }),
}));

/** Contrato del seed 007: alquiler R$ 2.000,00, multa 2 %, interés 1 %/mes. */
const DEMO_RENTAL = {
  id: 'rental-1',
  company_id: 'comp-1',
  property_id: 'prop-1',
  owner_id: 'owner-1',
  tenant_id: 'tenant-1',
  broker_id: 'broker-1',
  contract_id: null,
  start_date: '2025-12-01',
  end_date: '2026-11-30',
  monthly_value: 2000,
  due_day: 10,
  guarantee_type: 'deposit',
  guarantee_details: null,
  admin_commission_percent: 10,
  adjustment_index: 'IPCA',
  adjustment_period_months: 12,
  fine_percent: 2,
  interest_percent_monthly: 1,
  status: 'active',
  created_at: '2025-12-01T00:00:00.000Z',
  updated_at: '2025-12-01T00:00:00.000Z',
} as RentalContract;

/** Cargo de enero del seed: vencimiento 2026-01-10, esperado R$ 2.000,00, sin pagar. */
function demoCharge(overrides: Partial<RentCharge> = {}): RentCharge {
  return {
    id: 'charge-1',
    company_id: 'comp-1',
    rental_contract_id: 'rental-1',
    reference_month: '2026-01',
    due_date: '2026-01-10',
    expected_value: 2000,
    paid_value: 0,
    fine_value: 0,
    interest_value: 0,
    correction_value: 0,
    discount_value: 0,
    status: 'pending',
    days_late: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function demoPayment(overrides: Partial<RentPayment> = {}): RentPayment {
  return {
    id: 'payment-1',
    company_id: 'comp-1',
    rent_charge_id: 'charge-1',
    rental_contract_id: 'rental-1',
    paid_at: '2026-01-09T12:00:00.000Z',
    value: 2000,
    payment_method: 'pix',
    reference: 'Comprobante PIX 123',
    received_by: 'user-ana',
    created_at: '2026-01-09T12:00:00.000Z',
    updated_at: '2026-01-09T12:00:00.000Z',
    ...overrides,
  };
}

describe('registerPayment (registro manual, Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('rent_payments', {
      default: { data: [], error: null },
      single: { data: demoPayment(), error: null },
    });
    results.set('rent_receipts', {
      single: {
        data: {
          id: 'receipt-1',
          company_id: 'comp-1',
          rent_payment_id: 'payment-1',
          receipt_number: 'REC-2026-PAYMENT-',
          issued_at: '2026-01-09T12:00:00.000Z',
          pdf_storage_path: null,
          status: 'issued',
          created_at: '2026-01-09T12:00:00.000Z',
          updated_at: '2026-01-09T12:00:00.000Z',
        },
        error: null,
      },
    });
  });

  it('registrar un pago actualiza el saldo del cargo y genera el recibo', async () => {
    const result = await registerPayment(
      'comp-1',
      demoCharge(),
      DEMO_RENTAL,
      {
        rent_charge_id: 'charge-1',
        value: 2000,
        paid_at: '2026-01-09',
        payment_method: 'pix',
        reference: 'Comprobante PIX 123',
        discount_value: 0,
        duplicate_confirmed: false,
      },
      'user-ana',
    );

    expect(result.payment).toMatchObject({ value: 2000 });
    expect(result.receipt.receipt_number).toMatch(/^REC-2026-/);
    expect(result.chargePending).toBe(0);

    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({
      paid_value: 2000,
      status: 'paid',
      days_late: 0,
    });

    const receiptInsert = calls.find((c) => c.table === 'rent_receipts' && c.method === 'insert');
    expect(receiptInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      rent_payment_id: 'payment-1',
      status: 'issued',
    });
  });

  it('pago parcial deja el cargo como parcialmente pagado con saldo pendiente', async () => {
    const result = await registerPayment(
      'comp-1',
      demoCharge(),
      DEMO_RENTAL,
      {
        rent_charge_id: 'charge-1',
        value: 1000,
        paid_at: '2026-01-10',
        payment_method: 'bank_transfer',
        reference: null,
        discount_value: 0,
        duplicate_confirmed: false,
      },
      'user-ana',
    );

    expect(result.chargePending).toBe(1000);
    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({ paid_value: 1000, status: 'partially_paid' });
  });

  it('pago con atraso calcula multa e interés del contrato y los guarda en el cargo', async () => {
    const result = await registerPayment(
      'comp-1',
      demoCharge({ reference_month: '2025-12', due_date: '2025-12-10' }),
      DEMO_RENTAL,
      {
        rent_charge_id: 'charge-1',
        value: 2046.67,
        paid_at: '2025-12-20',
        payment_method: 'pix',
        reference: null,
        discount_value: 0,
        duplicate_confirmed: false,
      },
      'user-ana',
    );

    // Multa 40,00 + interés 6,67 → total 2.046,67, saldo 0.
    expect(result.late).toEqual({ daysLate: 10, fineValue: 40, interestValue: 6.67, hasLateRule: true });
    expect(result.chargeTotalDue).toBe(2046.67);
    expect(result.chargePending).toBe(0);
    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({
      fine_value: 40,
      interest_value: 6.67,
      days_late: 10,
      status: 'paid',
    });
  });

  it('sin regla de mora no calcula multa ni interés', async () => {
    const rentalWithoutLateRule = { ...DEMO_RENTAL, fine_percent: null, interest_percent_monthly: null };
    const result = await registerPayment(
      'comp-1',
      demoCharge({ reference_month: '2025-12', due_date: '2025-12-10' }),
      rentalWithoutLateRule,
      {
        rent_charge_id: 'charge-1',
        value: 2000,
        paid_at: '2025-12-20',
        payment_method: 'pix',
        reference: null,
        discount_value: 0,
        duplicate_confirmed: false,
      },
      'user-ana',
    );

    expect(result.late).toEqual({ daysLate: 10, fineValue: 0, interestValue: 0, hasLateRule: false });
    expect(result.chargeTotalDue).toBe(2000);
    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({ fine_value: 0, interest_value: 0 });
  });
});

describe('findDuplicatePayments / duplicado (Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
  });

  it('detecta un pago con el mismo alquiler, valor y fecha', async () => {
    results.set('rent_payments', { default: { data: [demoPayment()], error: null } });
    const duplicates = await findDuplicatePayments('comp-1', 'rental-1', 2000, '2026-01-09');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].id).toBe('payment-1');
  });

  it('no marca como duplicado un pago de otro día', async () => {
    results.set('rent_payments', { default: { data: [demoPayment()], error: null } });
    const duplicates = await findDuplicatePayments('comp-1', 'rental-1', 2000, '2026-01-10');
    expect(duplicates).toHaveLength(0);
  });

  it('registerPayment rechaza el duplicado si no se confirmó', async () => {
    results.set('rent_payments', {
      default: { data: [demoPayment()], error: null },
      single: { data: demoPayment(), error: null },
    });
    await expect(
      registerPayment(
        'comp-1',
        demoCharge(),
        DEMO_RENTAL,
        {
          rent_charge_id: 'charge-1',
          value: 2000,
          paid_at: '2026-01-09',
          payment_method: 'pix',
          reference: null,
          discount_value: 0,
          duplicate_confirmed: false,
        },
        'user-ana',
      ),
    ).rejects.toThrow('Ya existe un pago');
    expect(calls.some((c) => c.table === 'rent_payments' && c.method === 'insert')).toBe(false);
  });

  it('registerPayment acepta el duplicado cuando el usuario lo confirma', async () => {
    results.set('rent_payments', {
      default: { data: [demoPayment()], error: null },
      single: { data: demoPayment({ id: 'payment-2' }), error: null },
    });
    results.set('rent_receipts', {
      single: {
        data: { id: 'receipt-2', receipt_number: 'REC-2026-PAYMENT-', status: 'issued' },
        error: null,
      },
    });
    const result = await registerPayment(
      'comp-1',
      demoCharge(),
      DEMO_RENTAL,
      {
        rent_charge_id: 'charge-1',
        value: 2000,
        paid_at: '2026-01-09',
        payment_method: 'pix',
        reference: 'Segundo pago igual, confirmado',
        discount_value: 0,
        duplicate_confirmed: true,
      },
      'user-ana',
    );
    expect(result.payment.id).toBe('payment-2');
  });
});

describe('correctPayment (corrección con trazabilidad, Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('rent_payments', {
      single: { data: demoPayment({ value: 1200 }), error: null },
      default: { data: null, error: null },
    });
    results.set('rent_charges', { default: { data: null, error: null } });
  });

  it('corrige el valor, recalcula el cargo y deja la nota de corrección en la referencia', async () => {
    const payment = demoPayment({ value: 1000 });
    const charge = demoCharge({ paid_value: 1000, status: 'partially_paid' });
    const result = await correctPayment(payment, charge, {
      value: 1200,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: 'Comprobante PIX 123',
      reason: 'Valor digitado incorrectamente.',
    });

    expect(result.payment).toMatchObject({ value: 1200 });
    expect(result.chargePending).toBe(800);

    const paymentUpdate = calls.find((c) => c.table === 'rent_payments' && c.method === 'update');
    const reference = String(
      (paymentUpdate?.args[0] as { reference?: string } | undefined)?.reference ?? '',
    );
    expect(reference).toContain('[Corrección');
    expect(reference).toContain('1000.00 → 1200.00');
    expect(reference).toContain('Valor digitado incorrectamente.');
    expect(reference).toContain('Comprobante PIX 123');

    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({ paid_value: 1200, status: 'partially_paid' });
  });

  it('corregir hasta cubrir el total marca el cargo como pagado', async () => {
    const payment = demoPayment({ value: 1000 });
    const charge = demoCharge({ paid_value: 1000, status: 'partially_paid' });
    const result = await correctPayment(payment, charge, {
      value: 2000,
      paid_at: '2026-01-09',
      payment_method: 'pix',
      reference: null,
      reason: 'Se pagó el resto en el mismo comprobante.',
    });
    expect(result.chargePending).toBe(0);
    const chargeUpdate = calls.find((c) => c.table === 'rent_charges' && c.method === 'update');
    expect(chargeUpdate?.args[0]).toMatchObject({ paid_value: 2000, status: 'paid' });
  });
});
