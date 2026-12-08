import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  approveLaudo,
  changeCaseStatus,
  createJudicialCase,
  getJudicialCase,
  listJudicialCases,
  markLaudoDelivered,
  updateCaseFees,
} from '../../../src/features/pericias/services/cases';
import type { JudicialCase } from '../../../src/features/pericias/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_CASE: JudicialCase = {
  id: 'case-1',
  company_id: 'comp-1',
  case_number: '0001234-56.2026.8.12.0001',
  court: 'Tribunal de Justiça de Mato Grosso do Sul',
  vara: '1ª Vara Cível',
  comarca: 'Campo Grande - MS',
  plaintiff_id: 'contact-1',
  defendant_id: 'contact-2',
  plaintiff_lawyer_id: 'contact-3',
  defendant_lawyer_id: 'contact-4',
  expert_id: 'broker-1',
  appointment_date: '2026-11-20',
  object: 'Avaliação do valor de mercado do imóvel CAS-9007.',
  fees_value: 3500,
  fees_status: 'pending',
  report_storage_path: null,
  status: 'active',
  laudo_status: 'draft',
  laudo_approved_by: null,
  laudo_approved_at: null,
  laudo_draft: {},
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
};

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
  mock.storageCalls.length = 0;
  mock.storageBehavior.uploadError = null;
  mock.from.mockClear();
  mock.storageFrom.mockClear();
});

function callsOn(table: string, method: string) {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}

function tablesTouched(): string[] {
  return [...new Set(mock.calls.map((c) => c.table))];
}

describe('pericias: creación de expedientes', () => {
  it('crea un expediente activo con el laudo en borrador', async () => {
    mock.results.set('judicial_cases', {
      single: { data: DEMO_CASE, error: null },
    });
    const created = await createJudicialCase('comp-1', {
      case_number: '0001234-56.2026.8.12.0001',
      court: 'Tribunal de Justiça de Mato Grosso do Sul',
      vara: '1ª Vara Cível',
      comarca: 'Campo Grande - MS',
      plaintiff_id: 'contact-1',
      defendant_id: 'contact-2',
      object: 'Avaliação do valor de mercado do imóvel CAS-9007.',
      fees_value: 3500,
      fees_status: 'pending',
    });
    expect(created.case_number).toBe('0001234-56.2026.8.12.0001');
    expect(created.status).toBe('active');
    expect(created.laudo_status).toBe('draft');

    const inserts = callsOn('judicial_cases', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.company_id).toBe('comp-1');
    expect(payload.case_number).toBe('0001234-56.2026.8.12.0001');
    expect(payload.status).toBe('active');
    expect(payload.laudo_status).toBe('draft');
    expect(payload.fees_value).toBe(3500);
    expect(payload.fees_status).toBe('pending');
  });

  it('lista los expedientes de la empresa ordenados por actualización', async () => {
    mock.results.set('judicial_cases', { default: { data: [DEMO_CASE], error: null } });
    const cases = await listJudicialCases('comp-1');
    expect(cases).toHaveLength(1);
    expect(cases[0].case_number).toBe(DEMO_CASE.case_number);
    expect(callsOn('judicial_cases', 'eq').map((c) => c.args)).toContainEqual(['company_id', 'comp-1']);
    expect(callsOn('judicial_cases', 'order').map((c) => c.args)).toContainEqual([
      'updated_at',
      { ascending: false },
    ]);
  });

  it('busca por número de proceso', async () => {
    mock.results.set('judicial_cases', { default: { data: [DEMO_CASE], error: null } });
    await listJudicialCases('comp-1', { search: '0001234' });
    const orCalls = callsOn('judicial_cases', 'or');
    expect(orCalls).toHaveLength(1);
    expect(String(orCalls[0].args[0])).toContain('case_number.ilike.%0001234%');
  });
});

describe('pericias: flujo de estados del expediente', () => {
  it('permite suspender un expediente activo y reactivarlo', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: DEMO_CASE, error: null },
      single: { data: { ...DEMO_CASE, status: 'suspended' }, error: null },
    });
    const suspended = await changeCaseStatus('comp-1', 'case-1', 'suspended');
    expect(suspended.status).toBe('suspended');
    const updates = callsOn('judicial_cases', 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].args[0]).toEqual({ status: 'suspended' });

    mock.calls.length = 0;
    mock.results.set('judicial_cases', {
      maybeSingle: { data: { ...DEMO_CASE, status: 'suspended' }, error: null },
      single: { data: DEMO_CASE, error: null },
    });
    const reactivated = await changeCaseStatus('comp-1', 'case-1', 'active');
    expect(reactivated.status).toBe('active');
  });

  it('rechaza transiciones inválidas (cerrado → activo)', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: { ...DEMO_CASE, status: 'closed' }, error: null },
    });
    await expect(changeCaseStatus('comp-1', 'case-1', 'active')).rejects.toThrow(
      'No se puede pasar un expediente de "closed" a "active".',
    );
    expect(callsOn('judicial_cases', 'update')).toHaveLength(0);
  });

  it('rechaza cambiar el estado de un expediente inexistente', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: null, error: null },
    });
    await expect(changeCaseStatus('comp-1', 'case-1', 'closed')).rejects.toThrow(
      'Expediente no encontrado.',
    );
  });
});

describe('pericias: honorarios', () => {
  it('guarda solo los honorarios que introduce el usuario', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: DEMO_CASE, error: null },
      single: { data: { ...DEMO_CASE, fees_value: 4200, fees_status: 'paid' }, error: null },
    });
    const updated = await updateCaseFees('comp-1', 'case-1', {
      fees_value: 4200,
      fees_status: 'paid',
    });
    expect(updated.fees_value).toBe(4200);
    expect(updated.fees_status).toBe('paid');
    const updates = callsOn('judicial_cases', 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].args[0]).toEqual({ fees_value: 4200, fees_status: 'paid' });
  });
});

describe('pericias: aprobación del laudo', () => {
  it('exige confirmación explícita para aprobar el laudo', async () => {
    await expect(
      approveLaudo('comp-1', 'case-1', 'user-1', { confirmed: false }),
    ).rejects.toThrow('confirmación explícita');
    expect(callsOn('judicial_cases', 'update')).toHaveLength(0);
  });

  it('aprueba un borrador y registra quién y cuándo', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: DEMO_CASE, error: null },
      single: { data: { ...DEMO_CASE, laudo_status: 'approved' }, error: null },
    });
    const approved = await approveLaudo('comp-1', 'case-1', 'user-1', { confirmed: true });
    expect(approved.laudo_status).toBe('approved');
    const updates = callsOn('judicial_cases', 'update');
    expect(updates).toHaveLength(1);
    const payload = updates[0].args[0] as Record<string, unknown>;
    expect(payload.laudo_status).toBe('approved');
    expect(payload.laudo_approved_by).toBe('user-1');
    expect(typeof payload.laudo_approved_at).toBe('string');
  });

  it('no entrega un laudo que sigue en borrador', async () => {
    mock.results.set('judicial_cases', {
      maybeSingle: { data: DEMO_CASE, error: null },
    });
    await expect(markLaudoDelivered('comp-1', 'case-1')).rejects.toThrow(
      'Solo se puede entregar un laudo aprobado',
    );
    expect(callsOn('judicial_cases', 'update')).toHaveLength(0);
  });
});

describe('pericias: separación judicial / comercial', () => {
  it('las consultas de expedientes solo tocan judicial_cases, nunca valuations', async () => {
    mock.results.set('judicial_cases', {
      default: { data: [DEMO_CASE], error: null },
      maybeSingle: { data: DEMO_CASE, error: null },
    });
    await listJudicialCases('comp-1');
    await getJudicialCase('comp-1', 'case-1');
    const touched = tablesTouched();
    expect(touched).toEqual(['judicial_cases']);
    expect(touched).not.toContain('valuations');
    expect(mock.from).not.toHaveBeenCalledWith('valuations');
  });

  it('crear un expediente no toca la tabla de evaluaciones comerciales', async () => {
    mock.results.set('judicial_cases', {
      single: { data: DEMO_CASE, error: null },
    });
    await createJudicialCase('comp-1', {
      case_number: '0001234-56.2026.8.12.0001',
      object: 'Avaliação do valor de mercado do imóvel CAS-9007.',
    });
    expect(tablesTouched()).toEqual(['judicial_cases']);
  });
});
