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
    title: 'Reparação do teto',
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
  it('permite o fluxo pendente → orçada → aprovada → em execução → concluída', () => {
    expect(isAllowedTransition('planned', 'quoted')).toBe(true);
    expect(isAllowedTransition('quoted', 'approved')).toBe(true);
    expect(isAllowedTransition('approved', 'in_progress')).toBe(true);
    expect(isAllowedTransition('in_progress', 'done')).toBe(true);
  });

  it('rejeita saltos e retrocessos (concluída não volta a aprovada, pendente não salta para a execução)', () => {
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

  it('cria o projeto pendente, com sua classificação e sua empresa', async () => {
    const created = project();
    mock.results.set('repair_projects', { single: { data: created, error: null } });

    const result = await createRepair(
      COMPANY_ID,
      {
        property_id: 'prop-1',
        owner_id: 'owner-1',
        rental_contract_id: null,
        title: 'Reparação do teto',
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

  it('cria um investimento (não uma reparação) quando a classificação é investment', async () => {
    const created = project({ kind: 'investment', title: 'Melhoria da cozinha' });
    mock.results.set('repair_projects', { single: { data: created, error: null } });

    await createRepair(
      COMPANY_ID,
      {
        property_id: 'prop-1',
        owner_id: null,
        rental_contract_id: null,
        title: 'Melhoria da cozinha',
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

  it('aprovar altera o estado a approved e registra quem aprovou, quando e o valor', async () => {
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

  it('também aprova um projeto orçado (quoted)', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'quoted' }), error: null },
      single: { data: project({ status: 'approved', approved_value: 1200 }), error: null },
    });
    const result = await approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200);
    expect(result.status).toBe('approved');
  });

  it('não permite aprovar duas vezes nem aprovar um projeto concluído', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'approved', approved_value: 1200 }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200)).rejects.toThrow(
      'Só é possível aprovar um gasto pendente ou orçado.',
    );
    expect(callsTo(mock, 'repair_projects', 'update')).toHaveLength(0);

    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'done' }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 1200)).rejects.toThrow(
      'Só é possível aprovar um gasto pendente ou orçado.',
    );
  });

  it('rejeita um valor aprovado de 0 ou negativo', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'planned' }), error: null },
      single: { data: null, error: null },
    });
    await expect(approveRepair(COMPANY_ID, 'repair-1', APPROVER_ID, 0)).rejects.toThrow(
      'O valor aprovado deve ser maior que 0.',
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

  it('avança de aprovada a em execução', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'approved' }), error: null },
      single: { data: project({ status: 'in_progress' }), error: null },
    });
    const result = await setRepairStatus(COMPANY_ID, 'repair-1', 'in_progress');
    expect(result.status).toBe('in_progress');
  });

  it('rejeita uma transição não permitida sem escrever nada', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ status: 'planned' }), error: null },
      single: { data: null, error: null },
    });
    await expect(setRepairStatus(COMPANY_ID, 'repair-1', 'done')).rejects.toThrow(
      'Não é possível passar de "planned" para "done".',
    );
    expect(callsTo(mock, 'repair_projects', 'update')).toHaveLength(0);
  });
});
