import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createVisit,
  findOverlappingVisitsForScheduling,
  listUpcomingVisits,
  listVisits,
  listVisitsByClient,
  listVisitsByProperty,
  listVisitOptions,
  recordVisitResult,
  setVisitStatus,
} from '@/features/visitas/services/visits';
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

const DEMO_VISIT = {
  id: 'visit-1',
  company_id: 'comp-1',
  property_id: 'prop-1',
  client_id: 'contact-1',
  broker_id: 'broker-1',
  scheduled_at: '2026-12-10T10:00:00.000Z',
  duration_minutes: 60,
  status: 'scheduled',
  outcome: null,
  interest_level: null,
  proposal_value: null,
  feedback: null,
  next_action: null,
  next_action_at: null,
  created_by: 'user-ana',
  created_at: '2026-12-08T00:00:00.000Z',
  updated_at: '2026-12-08T00:00:00.000Z',
};

const DEMO_PROPERTY = {
  id: 'prop-1',
  code: 'APT-0001',
  title: 'Apartamento centro',
  address_street: 'Rua Brasil',
  address_number: '616',
  address_neighborhood: 'Centro',
  address_city: 'Campo Grande',
  address_state: 'MS',
};

const DEMO_CLIENT = { id: 'contact-1', full_name: 'María Compradora', phone: '+55 67 99999-0001' };
const DEMO_BROKER = { id: 'broker-1', user_id: 'user-carlos', creci: '012345', creci_state: 'MS' };
const DEMO_BROKER_PROFILE = { id: 'user-carlos', full_name: 'Carlos Corretor' };

/** Resultados por defecto para enriquecer visitas en las pruebas. */
function seedEnrichment() {
  results.set('properties', { default: { data: [DEMO_PROPERTY], error: null } });
  results.set('contacts', { default: { data: [DEMO_CLIENT], error: null } });
  results.set('brokers', { default: { data: [DEMO_BROKER], error: null } });
  results.set('profiles', { default: { data: [DEMO_BROKER_PROFILE], error: null } });
}

describe('createVisit / setVisitStatus (agendamiento, Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('visits', {
      single: { data: DEMO_VISIT, error: null },
      default: { data: null, error: null },
    });
  });

  it('agenda una visita con inmueble, cliente, corredor, fecha, hora y duración', async () => {
    const visit = await createVisit(
      'comp-1',
      {
        property_id: 'prop-1',
        client_id: 'contact-1',
        broker_id: 'broker-1',
        date: '2026-12-10',
        time: '10:00',
        duration_minutes: 60,
        status: 'scheduled',
        scheduled_at: '2026-12-10T10:00:00.000Z',
      },
      'user-ana',
    );

    expect(visit).toEqual(DEMO_VISIT);
    const insert = calls.find((c) => c.table === 'visits' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      property_id: 'prop-1',
      client_id: 'contact-1',
      broker_id: 'broker-1',
      scheduled_at: '2026-12-10T10:00:00.000Z',
      duration_minutes: 60,
      status: 'scheduled',
      created_by: 'user-ana',
    });
  });

  it('propaga el error si el agendamiento falla', async () => {
    results.set('visits', {
      single: { data: null, error: { message: 'el inmueble no existe' } },
    });
    await expect(
      createVisit(
        'comp-1',
        {
          property_id: 'prop-x',
          client_id: 'contact-1',
          broker_id: 'broker-1',
          date: '2026-12-10',
          time: '10:00',
          duration_minutes: 60,
          status: 'scheduled',
          scheduled_at: '2026-12-10T10:00:00.000Z',
        },
        'user-ana',
      ),
    ).rejects.toThrow('el inmueble no existe');
  });

  it('cambia el estado de una visita (confirmar)', async () => {
    await setVisitStatus('visit-1', 'confirmed');
    const update = calls.find((c) => c.table === 'visits' && c.method === 'update');
    expect(update?.args[0]).toEqual({ status: 'confirmed' });
  });
});

describe('recordVisitResult (resultado, Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    results.set('visits', { default: { data: null, error: null } });
  });

  it('marca la visita como realizada y guarda resultado, interés y próxima acción', async () => {
    await recordVisitResult('visit-1', {
      outcome: 'interested',
      interest_level: 'high',
      proposal_value: null,
      feedback: 'Le gustó el apartamento.',
      next_action: 'Enviar propuesta por escrito',
      next_action_at: '2026-12-12T09:00',
    });

    const update = calls.find((c) => c.table === 'visits' && c.method === 'update');
    expect(update?.args[0]).toMatchObject({
      status: 'done',
      outcome: 'interested',
      interest_level: 'high',
      feedback: 'Le gustó el apartamento.',
      next_action: 'Enviar propuesta por escrito',
      next_action_at: '2026-12-12T09:00',
    });
  });

  it('registra un descarte con su motivo', async () => {
    await recordVisitResult('visit-1', {
      outcome: 'not_interested',
      interest_level: 'low',
      proposal_value: null,
      feedback: 'El valor está por encima de su presupuesto.',
      next_action: null,
      next_action_at: null,
    });

    const update = calls.find((c) => c.table === 'visits' && c.method === 'update');
    expect(update?.args[0]).toMatchObject({
      status: 'done',
      outcome: 'not_interested',
      feedback: 'El valor está por encima de su presupuesto.',
    });
  });

  it('registra una propuesta con su valor', async () => {
    await recordVisitResult('visit-1', {
      outcome: 'proposal',
      interest_level: 'high',
      proposal_value: 340000,
      feedback: 'Quiere hacer una propuesta.',
      next_action: 'Preparar contrato',
      next_action_at: null,
    });

    const update = calls.find((c) => c.table === 'visits' && c.method === 'update');
    expect(update?.args[0]).toMatchObject({
      status: 'done',
      outcome: 'proposal',
      proposal_value: 340000,
    });
  });
});

describe('listVisits / listUpcomingVisits (agenda y recordatorios, Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    seedEnrichment();
  });

  it('lista las visitas de la empresa con inmueble, cliente y corredor resueltos', async () => {
    results.set('visits', { default: { data: [DEMO_VISIT], error: null } });
    const visits = await listVisits('comp-1');

    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({
      id: 'visit-1',
      property_code: 'APT-0001',
      property_title: 'Apartamento centro',
      property_address: 'Rua Brasil 616 · Centro · Campo Grande/MS',
      client_name: 'María Compradora',
      broker_name: 'Carlos Corretor',
      broker_creci: '012345 · MS',
    });
  });

  it('filtra la agenda por corredor y estado', async () => {
    results.set('visits', { default: { data: [], error: null } });
    await listVisits('comp-1', { brokerId: 'broker-1', status: 'confirmed' });

    const eqCalls = calls.filter((c) => c.table === 'visits' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'visits', method: 'eq', args: ['company_id', 'comp-1'] });
    expect(eqCalls).toContainEqual({ table: 'visits', method: 'eq', args: ['broker_id', 'broker-1'] });
    expect(eqCalls).toContainEqual({ table: 'visits', method: 'eq', args: ['status', 'confirmed'] });
  });

  it('las próximas visitas son solo agendadas o confirmadas en los próximos 7 días', async () => {
    results.set('visits', { default: { data: [DEMO_VISIT], error: null } });
    const upcoming = await listUpcomingVisits('comp-1', 7);

    expect(upcoming).toHaveLength(1);
    const inCall = calls.find((c) => c.table === 'visits' && c.method === 'in');
    expect(inCall?.args).toEqual(['status', ['scheduled', 'confirmed']]);
  });
});

describe('listVisitsByProperty / listVisitsByClient (historial, Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    seedEnrichment();
    results.set('visits', { default: { data: [DEMO_VISIT], error: null } });
  });

  it('historial por inmueble', async () => {
    const visits = await listVisitsByProperty('comp-1', 'prop-1');
    expect(visits).toHaveLength(1);
    const eqCalls = calls.filter((c) => c.table === 'visits' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'visits', method: 'eq', args: ['property_id', 'prop-1'] });
  });

  it('historial por cliente', async () => {
    const visits = await listVisitsByClient('comp-1', 'contact-1');
    expect(visits).toHaveLength(1);
    const eqCalls = calls.filter((c) => c.table === 'visits' && c.method === 'eq');
    expect(eqCalls).toContainEqual({ table: 'visits', method: 'eq', args: ['client_id', 'contact-1'] });
  });
});

describe('findOverlappingVisitsForScheduling (advertencia, Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
    seedEnrichment();
  });

  it('devuelve solo las visitas que se solapan con el horario propuesto', async () => {
    const overlapping = { ...DEMO_VISIT, id: 'visit-overlap', scheduled_at: '2026-12-10T10:00:00.000Z' };
    const later = { ...DEMO_VISIT, id: 'visit-later', scheduled_at: '2026-12-10T14:00:00.000Z' };
    const cancelled = {
      ...DEMO_VISIT,
      id: 'visit-cancelled',
      scheduled_at: '2026-12-10T10:00:00.000Z',
      status: 'cancelled',
    };
    results.set('visits', { default: { data: [overlapping, later, cancelled], error: null } });

    const conflicts = await findOverlappingVisitsForScheduling('comp-1', {
      broker_id: 'broker-1',
      scheduled_at: '2026-12-10T10:30:00.000Z',
      duration_minutes: 60,
    });

    expect(conflicts.map((v) => v.id)).toEqual(['visit-overlap']);
    expect(conflicts[0]).toMatchObject({ property_title: 'Apartamento centro' });
  });

  it('devuelve lista vacía cuando no hay solapamiento', async () => {
    results.set('visits', { default: { data: [], error: null } });
    const conflicts = await findOverlappingVisitsForScheduling('comp-1', {
      broker_id: 'broker-1',
      scheduled_at: '2026-12-10T10:30:00.000Z',
      duration_minutes: 60,
    });
    expect(conflicts).toEqual([]);
  });
});

describe('listVisitOptions (Etapa 5)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockClear();
  });

  it('devuelve inmuebles disponibles, clientes y corredores activos', async () => {
    results.set('properties', {
      default: { data: [{ id: 'prop-1', code: 'APT-0001', title: 'Apartamento centro', status: 'available' }], error: null },
    });
    results.set('contacts', {
      default: { data: [DEMO_CLIENT], error: null },
    });
    results.set('brokers', { default: { data: [DEMO_BROKER], error: null } });
    results.set('profiles', { default: { data: [DEMO_BROKER_PROFILE], error: null } });

    const options = await listVisitOptions('comp-1');
    expect(options.properties).toHaveLength(1);
    expect(options.clients).toHaveLength(1);
    expect(options.brokers).toEqual([
      { id: 'broker-1', full_name: 'Carlos Corretor', creci: '012345', creci_state: 'MS' },
    ]);
    const brokerEq = calls.filter((c) => c.table === 'brokers' && c.method === 'eq');
    expect(brokerEq).toContainEqual({ table: 'brokers', method: 'eq', args: ['status', 'active'] });
  });
});
