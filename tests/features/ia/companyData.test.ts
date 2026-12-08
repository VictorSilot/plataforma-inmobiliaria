import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import { loadCompanyDataSnapshot } from '../../../src/features/ia/services/companyData';
import { logAssistantInteraction } from '../../../src/features/ia/services/audit';

/**
 * Pruebas de la carga de datos del asistente y de su registro en
 * audit_log (Etapa 14). El cliente de Supabase está simulado.
 */

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const NOW = new Date('2026-03-05T10:00:00.000Z');

const CONTACTS = [
  { id: 'c-tenant', full_name: 'João Inquilino de Prueba', status: 'prospect', created_at: '2026-02-20T10:00:00Z' },
  { id: 'c-owner', full_name: 'María Propietaria de Prueba', status: 'active', created_at: '2026-02-01T10:00:00Z' },
];

const PROPERTIES = [
  { id: 'p1', code: 'APT-9001', title: 'Apartamento de prueba en el centro', status: 'available' },
  { id: 'p2', code: 'CAS-9002', title: 'Casa de prueba en el barrio', status: 'rented' },
];

const CONTRACTS = [
  {
    id: 'rc1',
    property_id: 'p2',
    tenant_id: 'c-tenant',
    end_date: '2026-03-20',
    monthly_value: 2000,
    status: 'active',
  },
];

const CHARGES = [
  {
    id: 'ch-overdue',
    rental_contract_id: 'rc1',
    reference_month: '2026-03',
    due_date: '2026-03-10',
    expected_value: 2000,
    paid_value: 0,
    status: 'overdue',
  },
  {
    id: 'ch-upcoming',
    rental_contract_id: 'rc1',
    reference_month: '2026-04',
    due_date: '2026-03-10',
    expected_value: 2000,
    paid_value: 0,
    status: 'pending',
  },
  {
    id: 'ch-future',
    rental_contract_id: 'rc1',
    reference_month: '2026-05',
    due_date: '2026-04-10',
    expected_value: 2000,
    paid_value: 0,
    status: 'pending',
  },
];

const VISITS = [
  {
    id: 'v1',
    property_id: 'p1',
    client_id: 'c-owner',
    scheduled_at: '2026-03-06T10:00:00.000Z',
    status: 'confirmed',
  },
];

describe('loadCompanyDataSnapshot', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mock.results.set('contacts', { default: { data: CONTACTS, error: null } });
    mock.results.set('properties', { default: { data: PROPERTIES, error: null } });
    mock.results.set('rental_contracts', { default: { data: CONTRACTS, error: null } });
    mock.results.set('rent_charges', { default: { data: CHARGES, error: null } });
    mock.results.set('visits', { default: { data: VISITS, error: null } });
  });

  it('clasifica vencidos y próximos desde los cargos reales', async () => {
    const snapshot = await loadCompanyDataSnapshot('comp-1', NOW);
    expect(snapshot.contactsTotal).toBe(2);
    expect(snapshot.activeRentalsCount).toBe(1);
    expect(snapshot.availablePropertiesCount).toBe(1);
    expect(snapshot.overdueCharges).toHaveLength(1);
    expect(snapshot.overdueCharges[0].id).toBe('ch-overdue');
    expect(snapshot.overdueCharges[0].tenantName).toBe('João Inquilino de Prueba');
    // El cargo de abril vence en 5 días: está en próximos, no en vencidos.
    expect(snapshot.upcomingCharges).toHaveLength(1);
    expect(snapshot.upcomingCharges[0].id).toBe('ch-upcoming');
    // El cargo de mayo queda fuera de la ventana de 7 días.
    expect(snapshot.upcomingCharges.map((c) => c.id)).not.toContain('ch-future');
  });

  it('incluye el contrato que vence en 30 días y la visita próxima', async () => {
    const snapshot = await loadCompanyDataSnapshot('comp-1', NOW);
    expect(snapshot.expiringContracts).toHaveLength(1);
    expect(snapshot.expiringContracts[0].endDate).toBe('2026-03-20');
    expect(snapshot.upcomingVisits).toHaveLength(1);
    expect(snapshot.upcomingVisits[0].clientName).toBe('María Propietaria de Prueba');
  });

  it('consulta solo la empresa del usuario (filtro company_id en cada tabla)', async () => {
    await loadCompanyDataSnapshot('comp-1', NOW);
    for (const table of ['contacts', 'properties', 'rental_contracts', 'rent_charges', 'visits']) {
      const companyFilter = mock.calls.find(
        (call) =>
          call.table === table &&
          call.method === 'eq' &&
          (call.args as unknown[])[0] === 'company_id' &&
          (call.args as unknown[])[1] === 'comp-1',
      );
      expect(companyFilter, `falta el filtro company_id en ${table}`).toBeDefined();
    }
  });
});

describe('logAssistantInteraction', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mock.results.set('audit_log', { default: { data: null, error: null } });
  });

  it('registra la interacción en audit_log con table_name ai_assistant', async () => {
    const result = await logAssistantInteraction('comp-1', 'user-1', {
      question: '¿Qué alquileres vencen?',
      mode: 'local',
      sources: ['rent_charges'],
      suggestedAction: 'Revisar el cargo en Alquileres.',
      approved: null,
    });
    expect(result.logged).toBe(true);
    const insert = mock.calls.find((call) => call.table === 'audit_log' && call.method === 'insert');
    expect(insert).toBeDefined();
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.table_name).toBe('ai_assistant');
    expect(row.action).toBe('view');
    expect(row.company_id).toBe('comp-1');
    expect((row.new_data as { mode: string }).mode).toBe('local');
  });

  it('si audit_log rechaza el registro, no lanza: devuelve logged=false con el motivo', async () => {
    mock.results.set('audit_log', {
      default: { data: null, error: { message: 'permission denied' } },
    });
    const result = await logAssistantInteraction('comp-1', 'user-1', {
      question: '¿Qué alquileres vencen?',
      mode: 'local',
      sources: ['rent_charges'],
      suggestedAction: null,
      approved: null,
    });
    expect(result.logged).toBe(false);
    expect(result.reason).toContain('service_role');
  });
});
