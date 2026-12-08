import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  approveRepair,
  createRepair,
  isAllowedTransition,
  setRepairStatus,
} from '@/features/reparaciones/services/repairs';
import type { RepairProject } from '@/features/reparaciones/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';
const APPROVER_ID = '22222222-2222-2222-2222-222222222222';

function project(overrides: Partial<RepairProject> = {}): RepairProject {
  return {
    id: 'repair-1',
    company_id: COMPANY_ID,
    property_id: 'prop-1',
    owner_id: 'owner-1',
    rental_contract_id: null,
    title: 'Reparación del techo',
    description: null,
    kind: 'repair',
    status: 'planned',
    estimated_value: 1000,
    actual_value: null,
    start_date: null,
    end_date: null,
    approved_by: null,
    approved_at: null,
    approved_value: null,
    created_by: null,
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
    ...overrides,
  };
}

describe('isAllowedTransition', () => {
  it('permite el flujo pendiente → presupuestada → aprobada → en ejecución → concluida', () => {
    expect(isAllowedTransition('planned', 'quoted')).toBe(true);
    expect(isAllowedTransition('quoted', 'approved')).toBe(true);
    expect(isAllowedTransition('approved', 'in_progress')).toBe(true);
    expect(isAllowedTransition('in_progress', 'done')).toBe(true);
  });

  it('rechaza saltos y retrocesos (concluida no vuelve a aprobada, pendiente no salta a ejecución)', () => {
    expect(isAllowedTransition('done', 'approved')).toBe(false);
    expect(isAllowedTransition('planned', 'in_progress')).toBe(false);
    expect(isAllowedTransition('done', 'in_progress')).toBe(false);
    expect(isAllowedTransition('cancelled', 'planned')).toBe(false);
  });
});

describe('createRepair', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('crea el proyecto pendiente, con su clasificación y su empresa', async () => {
    const created = project();
    mock.results.set('repair_projects', { single: { data: created, error: null } });

    const result = await createRepair(
      COMPANY_ID,
      {
        property_id: 'prop-1',
        owner_id: 'owner-1',
        rental_contract_id: null,
        title: 'Reparación del techo',
        description: null,
        kind: 'repair',
        estimated_value: 1000,
        start_date: null,
        end_date: null,
      },
      'user-1',
    );

    expect(result.status).toBe('planned');
    const inserts = callsTo(mock, 'repair_projects', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.company_id).toBe(COMPANY_ID);
    expect(payload.property_id).toBe('prop-1');
    expect(payload.kind).toBe('repair');
    expect(payload.status).toBe('planned');
    expect(payload.estimated_value).toBe(1000);
    expect(payload.created_by).toBe('user-1');
  });

  it('crea una inversión (no una reparación) cuando la clasificación es investment', async () => {
    const created = project({ kind: 'investment', title: 'Mejora de la cocina' });
    mock.results.set('repair_projects', { single: { data: created, error: null } });

    await createRepair(
      COMPANY_ID,
      {
        property_id: 'prop-1',
        owner_id: null,
        rental_contract_id: null,
        title: 'Mejora de la cocina',
        description: null,
        kind: 'investment',
        estimated_value: 1000,
        start_date: null,
        end_date: null,
      },
      null,
    );

    const inserts = callsTo(mock, 'repair_projects', 'insert');
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.kind).toBe('investment');
  });
});

describe('approveRepair', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('aprobar cambia el estado a approved y registra quién aprobó, cuándo y el monto', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'planned' }), error: null },
      single: {
        data: project({
          status: 'approved',
          approved_by: APPROVER_ID,
          approved_at: '2026-02-02T10:00:00.000Z',
          approved_value: 1200,
        }),
        error: null,
      },
    });

    const result = await approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200);

    expect(result.status).toBe('approved');
    expect(result.approved_by).toBe(APPROVER_ID);
    expect(result.approved_at).toBe('2026-02-02T10:00:00.000Z');
    expect(result.approved_value).toBe(1200);

    const updates = callsTo(mock, 'repair_projects', 'update');
    expect(updates).toHaveLength(1);
    const payload = updates[0].args[0] as Record<string, unknown>;
    expect(payload.status).toBe('approved');
    expect(payload.approved_by).toBe(APPROVER_ID);
    expect(typeof payload.approved_at).toBe('string');
    expect(payload.approved_value).toBe(1200);
  });

  it('también aprueba un proyecto presupuestado (quoted)', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'quoted' }), error: null },
      single: { data: project({ status: 'approved', approved_value: 1200 }), error: null },
    });
    const result = await approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200);
    expect(result.status).toBe('approved');
  });

  it('no permite aprobar dos veces ni aprobar un proyecto concluido', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'approved', approved_value: 1200 }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200)).rejects.toThrow(
      'Solo se puede aprobar un gasto pendiente o presupuestado.',
    );
    expect(callsTo(mock, 'repair_projects', 'update')).toHaveLength(0);

    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'done' }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200)).rejects.toThrow(
      'Solo se puede aprobar un gasto pendiente o presupuestado.',
    );
  });

  it('rechaza un valor aprobado de 0 o negativo', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'planned' }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 0)).rejects.toThrow(
      'El valor aprobado debe ser mayor que 0.',
    );
    expect(callsTo(mock, 'repair_projects', 'update')).toHaveLength(0);
  });
});

describe('setRepairStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('avanza de aprobada a en ejecución', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'approved' }), error: null },
      single: { data: project({ status: 'in_progress' }), error: null },
    });
    const result = await setRepairStatus(COMPANY_ID, 'repair-1', 'in_progress');
    expect(result.status).toBe('in_progress');
  });

  it('rechaza una transición no permitida sin escribir nada', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'planned' }), error: null },
      single: { data: null, error: null },
    });
    await expect(setRepairStatus(COMPANY_ID, 'repair-1', 'done')).rejects.toThrow(
      'No se puede pasar de "planned" a "done".',
    );
    expect(callsTo(mock, 'repair_projects', 'update')).toHaveLength(0);
  });
});
