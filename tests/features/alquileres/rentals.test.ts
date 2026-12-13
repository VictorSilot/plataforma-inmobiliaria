import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dueDateForMonth,
  getRental,
  listChargesByMonth,
  listRentals,
} from '@/features/alquileres/services/rentals';
import { createMockFrom, type CallRecord, type TableResult } from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: (table: string) => mockFrom(table) }),
}));

const DEMO_RENTAL = {
  id: 'rental-1',
  company_id: 'comp-1',
  property_id: 'prop-1',
  owner_id: 'owner-1',
  tenant_id: 'tenant-1',
  broker_id: null,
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
};

const DEMO_PROPERTY = {
  id: 'prop-1',
  code: 'CAS-9007',
  title: 'Casa de teste em locação',
  address_street: 'Rua das Flores',
  address_number: '700',
  address_neighborhood: 'Jardim dos Estados',
  address_city: 'Campo Grande',
  address_state: 'MS',
};

describe('dueDateForMonth', () => {
  it('usa o dia de vencimento do contrato', () => {
    expect(dueDateForMonth('2026-01', 10)).toBe('2026-01-10');
  });

  it('limita o dia ao último dia do mês (fevereiro)', () => {
    expect(dueDateForMonth('2026-02', 31)).toBe('2026-02-28');
  });

  it('fevereiro de ano bissexto', () => {
    expect(dueDateForMonth('2028-02', 31)).toBe('2028-02-29');
  });
});

describe('listRentals / getRental (Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('properties', { default: { data: [DEMO_PROPERTY], error: null } });
    results.set('contacts', {
      default: {
        data: [
          { id: 'owner-1', full_name: 'Maria Proprietária', phone: '+55 67 99999-4444' },
          { id: 'tenant-1', full_name: 'João Locatário', phone: '+55 67 99999-6666' },
        ],
        error: null,
      },
    });
  });

  it('lista as locações com proprietário, locatário e imóvel resolvidos', async () => {
    results.set('rental_contracts', { default: { data: [DEMO_RENTAL], error: null } });
    const rentals = await listRentals('comp-1');
    expect(rentals).toHaveLength(1);
    expect(rentals[0]).toMatchObject({
      property_code: 'CAS-9007',
      property_title: 'Casa de teste em locação',
      property_address: 'Rua das Flores 700 · Jardim dos Estados · Campo Grande/MS',
      owner_name: 'Maria Proprietária',
      tenant_name: 'João Locatário',
      broker_name: null,
    });
    const eqCalls = calls.filter((c) => c.table === 'rental_contracts' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'rental_contracts', method: 'eq', args: ['company_id', 'comp-1'] });
  });

  it('filtra por estado', async () => {
    results.set('rental_contracts', { default: { data: [], error: null } });
    await listRentals('comp-1', { status: 'active' });
    const eqCalls = calls.filter((c) => c.table === 'rental_contracts' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'rental_contracts', method: 'eq', args: ['status', 'active'] });
  });

  it('getRental retorna null se a locação não existir na empresa', async () => {
    results.set('rental_contracts', { maybeSingle: { data: null, error: null } });
    const rental = await getRental('comp-1', 'rental-inexistente');
    expect(rental).toBeNull();
  });
});

describe('listChargesByMonth (calendário de vencimentos, Etapa 7)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
  });

  it('lista as cobranças do mês de referência ordenadas por vencimento', async () => {
    const charge = {
      id: 'charge-1',
      company_id: 'comp-1',
      rental_contract_id: 'rental-1',
      reference_month: '2026-01',
      due_date: '2026-01-10',
      expected_value: 2000,
      paid_value: 2000,
      fine_value: 0,
      interest_value: 0,
      correction_value: 0,
      discount_value: 0,
      status: 'paid',
      days_late: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-09T00:00:00.000Z',
    };
    results.set('rent_charges', { default: { data: [charge], error: null } });
    const charges = await listChargesByMonth('comp-1', '2026-01');
    expect(charges).toHaveLength(1);
    expect(charges[0].reference_month).toBe('2026-01');
    const eqCalls = calls.filter((c) => c.table === 'rent_charges' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'rent_charges', method: 'eq', args: ['reference_month', '2026-01'] });
  });
});
