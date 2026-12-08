import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBroker,
  getBroker,
  getBrokerDashboard,
  listAvailableProfiles,
  listBrokers,
  setBrokerStatus,
  updateBroker,
} from '@/features/corredores/services/brokers';
import {
  createMockFrom,
  type CallRecord,
  type TableResult,
} from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: (table: string) => mockFrom(table) }),
}));

const DEMO_BROKER = {
  id: 'broker-1',
  company_id: 'comp-1',
  user_id: 'user-carlos',
  creci: '012345',
  creci_state: 'MS',
  specialties: ['sale', 'rent'],
  status: 'active',
  hired_at: '2025-01-15',
  documents: [],
  created_at: '2025-01-15T00:00:00.000Z',
  updated_at: '2025-01-15T00:00:00.000Z',
};

const DEMO_PROFILE = {
  id: 'user-carlos',
  company_id: 'comp-1',
  full_name: 'Carlos Corretor',
  email: 'carlos@example.com',
  phone: '+55 67 99999-0001',
  avatar_storage_path: null,
  job_title: 'Corretor',
  preferences: {},
  status: 'active',
  last_login_at: null,
  created_at: '2025-01-15T00:00:00.000Z',
  updated_at: '2025-01-15T00:00:00.000Z',
};

describe('listBrokers / getBroker (Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('brokers', { default: { data: [DEMO_BROKER], error: null } });
    results.set('profiles', { default: { data: [DEMO_PROFILE], error: null } });
  });

  it('lista los corredores de la empresa con el nombre de su usuario', async () => {
    const brokers = await listBrokers('comp-1');

    expect(brokers).toHaveLength(1);
    expect(brokers[0]).toMatchObject({
      id: 'broker-1',
      creci: '012345',
      full_name: 'Carlos Corretor',
      email: 'carlos@example.com',
    });
    const brokersQuery = calls.find((c) => c.table === 'brokers' && c.method === 'eq');
    expect(brokersQuery?.args).toEqual(['company_id', 'comp-1']);
  });

  it('devuelve un corredor por id con su perfil', async () => {
    results.set('brokers', {
      maybeSingle: { data: DEMO_BROKER, error: null },
    });
    const broker = await getBroker('comp-1', 'broker-1');
    expect(broker).toMatchObject({ id: 'broker-1', full_name: 'Carlos Corretor' });
  });

  it('devuelve null cuando el corredor no existe en la empresa', async () => {
    results.set('brokers', { maybeSingle: { data: null, error: null } });
    const broker = await getBroker('comp-1', 'inexistente');
    expect(broker).toBeNull();
  });
});

describe('createBroker / updateBroker / setBrokerStatus (Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('brokers', {
      single: { data: DEMO_BROKER, error: null },
      default: { data: null, error: null },
    });
    results.set('profiles', { default: { data: [DEMO_PROFILE], error: null } });
  });

  it('crea un corredor vinculado al usuario, con CRECI y especialidades', async () => {
    const broker = await createBroker('comp-1', {
      user_id: 'user-carlos',
      creci: '012345',
      creci_state: 'MS',
      specialties: ['sale', 'rent'],
      status: 'active',
      hired_at: '2025-01-15',
      documents: [],
    });

    expect(broker).toEqual(DEMO_BROKER);
    const insert = calls.find((c) => c.table === 'brokers' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      user_id: 'user-carlos',
      creci: '012345',
      creci_state: 'MS',
      specialties: ['sale', 'rent'],
      status: 'active',
    });
  });

  it('guarda la UF del CRECI en mayúsculas aunque llegue en minúsculas', async () => {
    await createBroker('comp-1', {
      user_id: 'user-carlos',
      creci: '012345',
      creci_state: 'ms',
      specialties: [],
      status: undefined,
      hired_at: null,
      documents: undefined,
    });

    const insert = calls.find((c) => c.table === 'brokers' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      creci_state: 'MS',
      specialties: [],
      status: 'active',
      documents: [],
    });
  });

  it('propaga el error si el CRECI ya existe en la empresa', async () => {
    results.set('brokers', {
      single: { data: null, error: { message: 'duplicate key value violates unique constraint "uq_brokers_company_creci"' } },
    });
    await expect(
      createBroker('comp-1', {
        user_id: 'user-ana',
        creci: '012345',
        creci_state: 'MS',
        specialties: [],
        status: 'active',
        hired_at: null,
        documents: [],
      }),
    ).rejects.toThrow('uq_brokers_company_creci');
  });

  it('actualiza la ficha sin cambiar el usuario vinculado', async () => {
    await updateBroker('broker-1', {
      creci: '099999',
      creci_state: 'MS',
      specialties: ['appraisal'],
      status: 'active',
      hired_at: '2025-01-15',
      documents: [],
    });

    const update = calls.find((c) => c.table === 'brokers' && c.method === 'update');
    expect(update?.args[0]).toMatchObject({ creci: '099999', specialties: ['appraisal'] });
    expect(update?.args[0]).not.toHaveProperty('user_id');
  });

  it('desactiva un corredor (borrado lógico, no físico)', async () => {
    await setBrokerStatus('broker-1', 'inactive');
    const update = calls.find((c) => c.table === 'brokers' && c.method === 'update');
    expect(update?.args[0]).toEqual({ status: 'inactive' });
    expect(calls.some((c) => c.method === 'delete')).toBe(false);
  });
});

describe('listAvailableProfiles (Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
  });

  it('devuelve solo los usuarios activos sin ficha de corredor', async () => {
    const ana = { ...DEMO_PROFILE, id: 'user-ana', full_name: 'Ana Administradora' };
    results.set('profiles', { default: { data: [DEMO_PROFILE, ana], error: null } });
    results.set('brokers', { default: { data: [{ user_id: 'user-carlos' }], error: null } });

    const available = await listAvailableProfiles('comp-1');
    expect(available).toEqual([ana]);
  });
});

describe('getBrokerDashboard (Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
  });

  it('agrega clientes asignados, captaciones y visitas del corredor', async () => {
    results.set('brokers', { maybeSingle: { data: DEMO_BROKER, error: null } });
    results.set('profiles', {
      default: {
        data: [
          DEMO_PROFILE,
          { id: 'user-x', full_name: 'Cliente X' },
        ],
        error: null,
      },
    });
    results.set('contacts', {
      default: {
        data: [
          { id: 'contact-1', full_name: 'María Compradora', status: 'prospect' },
          { id: 'contact-2', full_name: 'João Vendedor', status: 'active' },
        ],
        error: null,
      },
    });
    results.set('captures', {
      default: {
        data: [
          {
            id: 'capture-1',
            property_id: 'prop-1',
            status: 'active',
            capture_date: '2026-12-01',
            end_date: '2027-06-01',
          },
          {
            id: 'capture-2',
            property_id: 'prop-2',
            status: 'expired',
            capture_date: '2026-01-01',
            end_date: '2026-07-01',
          },
        ],
        error: null,
      },
    });
    results.set('visits', {
      default: {
        data: [
          {
            id: 'visit-1',
            property_id: 'prop-1',
            client_id: 'contact-1',
            scheduled_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            status: 'confirmed',
            outcome: null,
          },
          {
            id: 'visit-2',
            property_id: 'prop-1',
            client_id: 'contact-1',
            scheduled_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
            status: 'done',
            outcome: 'interested',
          },
        ],
        error: null,
      },
    });
    results.set('properties', {
      default: {
        data: [
          { id: 'prop-1', code: 'APT-0001', title: 'Apartamento centro' },
          { id: 'prop-2', code: 'CAS-0002', title: 'Casa barrio' },
        ],
        error: null,
      },
    });

    const dashboard = await getBrokerDashboard('comp-1', 'broker-1');

    expect(dashboard.broker.full_name).toBe('Carlos Corretor');
    expect(dashboard.counts).toEqual({
      assignedClients: 2,
      activeCaptures: 1,
      totalVisits: 2,
      upcomingVisits: 1,
      doneVisits: 1,
    });
    expect(dashboard.captures[0]).toMatchObject({
      property_code: 'APT-0001',
      property_title: 'Apartamento centro',
    });
    expect(dashboard.visits[0]).toMatchObject({
      client_name: 'María Compradora',
      property_title: 'Apartamento centro',
    });
  });

  it('falla si el corredor no existe', async () => {
    results.set('brokers', { maybeSingle: { data: null, error: null } });
    await expect(getBrokerDashboard('comp-1', 'inexistente')).rejects.toThrow(
      'Corredor no encontrado.',
    );
  });
});
