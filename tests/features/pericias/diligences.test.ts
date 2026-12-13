import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  addCaseDiligence,
  cancelDiligence,
  completeDiligence,
  listCaseDiligences,
} from '../../../src/features/pericias/services/diligences';
import { buildCaseHistory } from '../../../src/features/pericias/services/proceedings';
import type { CaseDiligence, CaseProceeding } from '../../../src/features/pericias/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_DILIGENCE: CaseDiligence = {
  id: 'dil-1',
  company_id: 'comp-1',
  judicial_case_id: 'case-1',
  type: 'inspection',
  description: 'Inspeção do imóvel CAS-9007.',
  scheduled_at: '2026-12-02T09:00:00-04:00',
  done_at: null,
  status: 'scheduled',
  property_id: 'prop-1',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
  mock.from.mockClear();
});

function callsOn(table: string, method: string) {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}

describe('perícias: registro de diligências', () => {
  it('registra uma diligência agendada no processo', async () => {
    mock.results.set('case_diligences', {
      single: { data: DEMO_DILIGENCE, error: null },
    });
    const created = await addCaseDiligence('comp-1', 'case-1', {
      type: 'inspection',
      description: 'Inspeção do imóvel CAS-9007.',
      scheduled_at: '2026-12-02T09:00:00-04:00',
      property_id: 'prop-1',
    });
    expect(created.status).toBe('scheduled');
    expect(created.type).toBe('inspection');

    const inserts = callsOn('case_diligences', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.company_id).toBe('comp-1');
    expect(payload.judicial_case_id).toBe('case-1');
    expect(payload.type).toBe('inspection');
    expect(payload.status).toBe('scheduled');
    expect(payload.property_id).toBe('prop-1');
  });

  it('listàs diligências do processo', async () => {
    mock.results.set('case_diligences', {
      default: { data: [DEMO_DILIGENCE], error: null },
    });
    const diligences = await listCaseDiligences('comp-1', 'case-1');
    expect(diligences).toHaveLength(1);
    expect(callsOn('case_diligences', 'eq').map((c) => c.args)).toContainEqual([
      'judicial_case_id',
      'case-1',
    ]);
  });

  it('marca uma diligência como realizada com data de realização', async () => {
    mock.results.set('case_diligences', {
      maybeSingle: { data: DEMO_DILIGENCE, error: null },
      single: { data: { ...DEMO_DILIGENCE, status: 'done' }, error: null },
    });
    const done = await completeDiligence('comp-1', 'case-1', 'dil-1');
    expect(done.status).toBe('done');
    const updates = callsOn('case_diligences', 'update');
    expect(updates).toHaveLength(1);
    const payload = updates[0].args[0] as Record<string, unknown>;
    expect(payload.status).toBe('done');
    expect(typeof payload.done_at).toBe('string');
  });

  it('não conclui uma diligência já realizada nem uma cancelada', async () => {
    mock.results.set('case_diligences', {
      maybeSingle: { data: { ...DEMO_DILIGENCE, status: 'done' }, error: null },
    });
    await expect(completeDiligence('comp-1', 'case-1', 'dil-1')).rejects.toThrow(
      'já está marcada como realizada',
    );

    mock.results.set('case_diligences', {
      maybeSingle: { data: { ...DEMO_DILIGENCE, status: 'cancelled' }, error: null },
    });
    await expect(completeDiligence('comp-1', 'case-1', 'dil-1')).rejects.toThrow(
      'Não é possível concluir uma diligência cancelada',
    );
    expect(callsOn('case_diligences', 'update')).toHaveLength(0);
  });

  it('cancela uma diligência agendada', async () => {
    mock.results.set('case_diligences', {
      maybeSingle: { data: DEMO_DILIGENCE, error: null },
      single: { data: { ...DEMO_DILIGENCE, status: 'cancelled' }, error: null },
    });
    const cancelled = await cancelDiligence('comp-1', 'case-1', 'dil-1');
    expect(cancelled.status).toBe('cancelled');
  });
});

describe('perícias: a diligência fica no histórico do processo', () => {
  const proceeding: CaseProceeding = {
    id: 'proc-1',
    company_id: 'comp-1',
    judicial_case_id: 'case-1',
    type: 'filing',
    description: 'Nomeação do perito.',
    occurred_at: '2026-11-20T09:00:00-04:00',
    deadline_at: null,
    document_storage_path: null,
    created_by: 'user-1',
    deadline_resolved_at: null,
    deadline_resolved_by: null,
    created_at: '2026-11-20T09:00:00Z',
    updated_at: '2026-11-20T09:00:00Z',
  };

  it('mistura andamentos e diligências em uma linha de tempo cronológica', () => {
    const history = buildCaseHistory(
      [proceeding],
      [
        DEMO_DILIGENCE,
        {
          ...DEMO_DILIGENCE,
          id: 'dil-2',
          type: 'measurement',
          description: 'Medição de áreas.',
          scheduled_at: '2026-12-15T09:00:00-04:00',
          status: 'scheduled',
          created_at: '2026-12-05T10:00:00Z',
        },
      ],
    );
    // A diligência agendada (15 dez) é a mais recente; depois a
    // inspeção (2 dez); depois a nomeação (20 nov).
    expect(history.map((item) => item.id)).toEqual(['dil-2', 'dil-1', 'proc-1']);
    expect(history[0].kind).toBe('diligence');
    expect(history[2].kind).toBe('proceeding');
  });

  it('uma diligência realizada aparece com sua data de realização e seu status', () => {
    const history = buildCaseHistory(
      [],
      [{ ...DEMO_DILIGENCE, status: 'done', done_at: '2026-12-02T11:30:00-04:00' }],
    );
    expect(history).toHaveLength(1);
    expect(history[0].occurredAt).toBe('2026-12-02T11:30:00-04:00');
    expect(history[0].statusLabel).toBe('Realizada');
  });

  it('um histórico vazio não inventa registros', () => {
    expect(buildCaseHistory([], [])).toEqual([]);
  });
});
