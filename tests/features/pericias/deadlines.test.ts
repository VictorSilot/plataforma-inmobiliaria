import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  isDeadlineOverdue,
  listAllDeadlines,
  listCaseDeadlines,
  resolveDeadline,
  sortDeadlinesByDueDate,
  toCaseDeadline,
} from '../../../src/features/pericias/services/proceedings';
import type { CaseProceeding } from '../../../src/features/pericias/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const NOW = new Date('2026-12-08T12:00:00-04:00');

function makeProceeding(overrides: Partial<CaseProceeding>): CaseProceeding {
  return {
    id: 'proc-1',
    company_id: 'comp-1',
    judicial_case_id: 'case-1',
    type: 'deadline',
    description: 'Plazo de prueba.',
    occurred_at: '2026-11-25T10:00:00-04:00',
    deadline_at: null,
    document_storage_path: null,
    created_by: 'user-1',
    deadline_resolved_at: null,
    deadline_resolved_by: null,
    created_at: '2026-11-25T10:00:00Z',
    updated_at: '2026-11-25T10:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
  mock.from.mockClear();
});

describe('pericias: plazos vencidos (regla pura)', () => {
  it('un plazo pasado sin atender está vencido', () => {
    const proceeding = makeProceeding({ deadline_at: '2026-12-01T17:00:00-04:00' });
    expect(isDeadlineOverdue(proceeding, NOW)).toBe(true);
    expect(toCaseDeadline(proceeding, NOW).deadlineLabel).toBe('Vencido');
  });

  it('un plazo futuro sin atender es próximo, no vencido', () => {
    const proceeding = makeProceeding({ deadline_at: '2026-12-20T17:00:00-04:00' });
    expect(isDeadlineOverdue(proceeding, NOW)).toBe(false);
    expect(toCaseDeadline(proceeding, NOW).deadlineLabel).toBe('Próximo');
  });

  it('un plazo pasado pero atendido ya no está vencido', () => {
    const proceeding = makeProceeding({
      deadline_at: '2026-12-01T17:00:00-04:00',
      deadline_resolved_at: '2026-12-05T09:00:00-04:00',
      deadline_resolved_by: 'user-1',
    });
    expect(isDeadlineOverdue(proceeding, NOW)).toBe(false);
    expect(toCaseDeadline(proceeding, NOW).deadlineLabel).toBe('Atendido');
  });

  it('un andamiento sin plazo nunca está vencido', () => {
    const proceeding = makeProceeding({ type: 'filing', deadline_at: null });
    expect(isDeadlineOverdue(proceeding, NOW)).toBe(false);
  });
});

describe('pericias: plazos ordenados por vencimiento', () => {
  it('ordena por fecha de vencimiento, la más próxima primero', () => {
    const late = makeProceeding({ id: 'proc-late', deadline_at: '2026-12-20T17:00:00-04:00' });
    const early = makeProceeding({ id: 'proc-early', deadline_at: '2026-12-01T17:00:00-04:00' });
    const middle = makeProceeding({ id: 'proc-middle', deadline_at: '2026-12-10T17:00:00-04:00' });
    const sorted = sortDeadlinesByDueDate([late, early, middle]);
    expect(sorted.map((p) => p.id)).toEqual(['proc-early', 'proc-middle', 'proc-late']);
  });

  it('listCaseDeadlines devuelve solo andamientos con plazo, ordenados y con etiqueta', async () => {
    const rows = [
      makeProceeding({ id: 'proc-late', deadline_at: '2026-12-20T17:00:00-04:00' }),
      makeProceeding({
        id: 'proc-filing',
        type: 'filing',
        description: 'Protocolo sin plazo.',
        deadline_at: null,
      }),
      makeProceeding({ id: 'proc-early', deadline_at: '2026-12-01T17:00:00-04:00' }),
    ];
    mock.results.set('case_proceedings', { default: { data: rows, error: null } });
    const deadlines = await listCaseDeadlines('comp-1', 'case-1', NOW);
    expect(deadlines.map((d) => d.id)).toEqual(['proc-early', 'proc-late']);
    expect(deadlines[0].isOverdue).toBe(true);
    expect(deadlines[0].deadlineLabel).toBe('Vencido');
    expect(deadlines[1].isOverdue).toBe(false);
    expect(deadlines[1].deadlineLabel).toBe('Próximo');
  });

  it('listAllDeadlines ordena por vencimiento en la consulta y trae el número de proceso', async () => {
    const rows = [
      {
        ...makeProceeding({ id: 'proc-1', deadline_at: '2026-12-01T17:00:00-04:00' }),
        judicial_cases: { case_number: '0001234-56.2026.8.12.0001' },
      },
    ];
    mock.results.set('case_proceedings', { default: { data: rows, error: null } });
    const deadlines = await listAllDeadlines('comp-1', NOW);
    expect(deadlines).toHaveLength(1);
    expect(deadlines[0].case_number).toBe('0001234-56.2026.8.12.0001');
    expect(deadlines[0].isOverdue).toBe(true);
    const orderCalls = mock.calls.filter(
      (c) => c.table === 'case_proceedings' && c.method === 'order',
    );
    expect(orderCalls.map((c) => c.args)).toContainEqual([
      'deadline_at',
      { ascending: true },
    ]);
  });
});

describe('pericias: atender un plazo', () => {
  it('marca el plazo como atendido con fecha y usuario', async () => {
    const resolved = makeProceeding({
      deadline_at: '2026-12-01T17:00:00-04:00',
      deadline_resolved_at: '2026-12-08T12:00:00-04:00',
      deadline_resolved_by: 'user-1',
    });
    mock.results.set('case_proceedings', {
      single: { data: resolved, error: null },
    });
    const result = await resolveDeadline('comp-1', 'case-1', 'proc-1', 'user-1');
    expect(result.deadline_resolved_at).not.toBeNull();
    expect(result.deadline_resolved_by).toBe('user-1');
    const updates = mock.calls.filter(
      (c) => c.table === 'case_proceedings' && c.method === 'update',
    );
    expect(updates).toHaveLength(1);
    const payload = updates[0].args[0] as Record<string, unknown>;
    expect(typeof payload.deadline_resolved_at).toBe('string');
    expect(payload.deadline_resolved_by).toBe('user-1');
  });
});
