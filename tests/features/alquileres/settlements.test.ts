import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeMonthlySettlement,
  createCommission,
  createSettlementForRental,
  listSettlementsByMonth,
  markSettlementPaid,
} from '@/features/alquileres/services/settlements';
import type { RentalContract, RentPayment } from '@/features/alquileres/types';
import { createMockFrom, type CallRecord, type TableResult } from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: (table: string) => mockFrom(table) }),
}));

/** Contrato del seed 007: comisión de administración 10 %. */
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

/** Pago de enero del seed: R$ 2.000,00 el 2026-01-09. */
const JANUARY_PAYMENT = {
  id: 'payment-1',
  company_id: 'comp-1',
  rent_charge_id: 'charge-1',
  rental_contract_id: 'rental-1',
  paid_at: '2026-01-09T12:00:00.000Z',
  value: 2000,
  payment_method: 'pix',
  reference: null,
  received_by: null,
  created_at: '2026-01-09T12:00:00.000Z',
  updated_at: '2026-01-09T12:00:00.000Z',
} as RentPayment;

describe('computeMonthlySettlement (liquidación con valores del seed 007)', () => {
  it('enero: pagado 2.000,00 − comisión 10 % (200,00) − gastos 50,00 = neto 1.750,00', () => {
    const settlement = computeMonthlySettlement([JANUARY_PAYMENT], '2026-01', DEMO_RENTAL, 50);
    expect(settlement).toEqual({
      tenantPaidValue: 2000,
      commissionValue: 200,
      expensesValue: 50,
      netValue: 1750,
      hasCommissionRule: true,
    });
  });

  it('solo suma los pagos del mes de referencia', () => {
    const februaryPayment = { ...JANUARY_PAYMENT, id: 'payment-2', paid_at: '2026-02-10T12:00:00.000Z', value: 1000 };
    const settlement = computeMonthlySettlement(
      [JANUARY_PAYMENT, februaryPayment],
      '2026-01',
      DEMO_RENTAL,
      0,
    );
    expect(settlement.tenantPaidValue).toBe(2000);
    expect(settlement.netValue).toBe(1800);
  });

  it('sin comisión configurada el neto es pagado − gastos', () => {
    const rentalWithoutCommission = { ...DEMO_RENTAL, admin_commission_percent: null };
    const settlement = computeMonthlySettlement([JANUARY_PAYMENT], '2026-01', rentalWithoutCommission, 50);
    expect(settlement.commissionValue).toBe(0);
    expect(settlement.netValue).toBe(1950);
    expect(settlement.hasCommissionRule).toBe(false);
  });

  it('mes sin pagos: todo en cero', () => {
    const settlement = computeMonthlySettlement([], '2026-03', DEMO_RENTAL, 0);
    expect(settlement).toEqual({
      tenantPaidValue: 0,
      commissionValue: 0,
      expensesValue: 0,
      netValue: 0,
      hasCommissionRule: true,
    });
  });
});

describe('createSettlementForRental (persistencia, Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('owner_settlements', {
      single: {
        data: {
          id: 'settlement-1',
          company_id: 'comp-1',
          rental_contract_id: 'rental-1',
          owner_id: 'owner-1',
          reference_month: '2026-01',
          tenant_paid_value: 2000,
          commission_value: 200,
          expenses_value: 50,
          net_value: 1750,
          transfer_date: null,
          status: 'pending',
          financial_transaction_id: null,
          created_at: '2026-01-15T00:00:00.000Z',
          updated_at: '2026-01-15T00:00:00.000Z',
        },
        error: null,
      },
    });
  });

  it('crea la liquidación con el neto verificado a mano (1.750,00)', async () => {
    const settlement = await createSettlementForRental('comp-1', DEMO_RENTAL, {
      reference_month: '2026-01',
      tenantPaidValue: 2000,
      expensesValue: 50,
    });
    expect(settlement.net_value).toBe(1750);
    const insert = calls.find((c) => c.table === 'owner_settlements' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      rental_contract_id: 'rental-1',
      owner_id: 'owner-1',
      reference_month: '2026-01',
      tenant_paid_value: 2000,
      commission_value: 200,
      expenses_value: 50,
      net_value: 1750,
      status: 'pending',
    });
  });

  it('marca la liquidación como pagada con su fecha de transferencia', async () => {
    results.set('owner_settlements', { default: { data: null, error: null } });
    await markSettlementPaid('settlement-1', '2026-01-15');
    const update = calls.find((c) => c.table === 'owner_settlements' && c.method === 'update');
    expect(update?.args[0]).toEqual({ status: 'paid', transfer_date: '2026-01-15' });
  });
});

describe('listSettlementsByMonth (Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('owner_settlements', {
      default: {
        data: [
          {
            id: 'settlement-1',
            company_id: 'comp-1',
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
            created_at: '2026-01-15T00:00:00.000Z',
            updated_at: '2026-01-15T00:00:00.000Z',
          },
        ],
        error: null,
      },
    });
    results.set('contacts', { default: { data: [{ id: 'owner-1', full_name: 'María Propietaria' }], error: null } });
    results.set('rental_contracts', { default: { data: [{ id: 'rental-1', property_id: 'prop-1' }], error: null } });
    results.set('properties', { default: { data: [{ id: 'prop-1', title: 'Casa de prueba' }], error: null } });
  });

  it('resuelve propietario e inmueble y distingue recibido, retenido y transferido', async () => {
    const settlements = await listSettlementsByMonth('comp-1', '2026-01');
    expect(settlements).toHaveLength(1);
    expect(settlements[0]).toMatchObject({
      owner_name: 'María Propietaria',
      property_title: 'Casa de prueba',
      tenant_paid_value: 2000,
      commission_value: 200,
      expenses_value: 50,
      net_value: 1750,
      transfer_date: '2026-01-15',
      status: 'paid',
    });
  });
});

describe('createCommission (regla configurada, Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('commission_rules', {
      maybeSingle: {
        data: {
          id: 'rule-1',
          company_id: 'comp-1',
          name: 'Administración de alquiler — EJEMPLO DE PRUEBA',
          type: 'administration',
          percent: 10,
          min_value: null,
          max_value: null,
          is_active: true,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        error: null,
      },
    });
    results.set('commissions', {
      single: {
        data: {
          id: 'commission-1',
          company_id: 'comp-1',
          broker_id: 'broker-1',
          commission_rule_id: 'rule-1',
          source_type: 'administration',
          source_id: 'rental-1',
          base_value: 2000,
          percent: 10,
          value: 200,
          status: 'pending',
          paid_at: null,
          financial_transaction_id: null,
          created_at: '2026-01-15T00:00:00.000Z',
          updated_at: '2026-01-15T00:00:00.000Z',
        },
        error: null,
      },
    });
  });

  it('calcula la comisión con la regla: base 2.000,00 × 10 % = 200,00', async () => {
    const commission = await createCommission('comp-1', {
      broker_id: 'broker-1',
      commission_rule_id: 'rule-1',
      source_type: 'administration',
      source_id: 'rental-1',
      base_value: 2000,
    });
    expect(commission.value).toBe(200);
    const insert = calls.find((c) => c.table === 'commissions' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      broker_id: 'broker-1',
      commission_rule_id: 'rule-1',
      base_value: 2000,
      percent: 10,
      value: 200,
      status: 'pending',
    });
  });

  it('rechaza una regla inactiva', async () => {
    results.set('commission_rules', {
      maybeSingle: {
        data: {
          id: 'rule-1',
          company_id: 'comp-1',
          name: 'Regla vieja',
          type: 'administration',
          percent: 10,
          min_value: null,
          max_value: null,
          is_active: false,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
        error: null,
      },
    });
    await expect(
      createCommission('comp-1', {
        broker_id: 'broker-1',
        commission_rule_id: 'rule-1',
        source_type: 'administration',
        source_id: 'rental-1',
        base_value: 2000,
      }),
    ).rejects.toThrow('inactiva');
  });
});
