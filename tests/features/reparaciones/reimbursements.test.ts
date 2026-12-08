import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  createReimbursementAgreement,
  registerReimbursement,
} from '@/features/reparaciones/services/payments';
import type { ReimbursementAgreement, RepairProject } from '@/features/reparaciones/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

/** Acuerdo del seed: invertido 1200, reembolsado 500, saldo 700. */
function agreement(overrides: Partial<ReimbursementAgreement> = {}): ReimbursementAgreement {
  return {
    id: 'agreement-1',
    company_id: COMPANY_ID,
    repair_project_id: 'repair-1',
    rental_contract_id: 'rental-1',
    recipient_id: 'tenant-1',
    invested_value: 1200,
    reimbursed_value: 500,
    balance_value: 700,
    expected_recovery_date: '2026-06-30',
    status: 'active',
    terms: null,
    created_at: '2026-02-15T00:00:00Z',
    updated_at: '2026-02-15T00:00:00Z',
    ...overrides,
  };
}

function project(overrides: Partial<RepairProject> = {}): RepairProject {
  return {
    id: 'repair-1',
    company_id: COMPANY_ID,
    property_id: 'prop-1',
    owner_id: 'owner-1',
    rental_contract_id: 'rental-1',
    title: 'Mejora de la cocina',
    description: null,
    kind: 'investment',
    status: 'done',
    estimated_value: 1000,
    actual_value: 1200,
    start_date: '2026-02-01',
    end_date: '2026-02-15',
    approved_by: '22222222-2222-2222-2222-222222222222',
    approved_at: '2026-02-02T10:00:00Z',
    approved_value: 1200,
    created_by: null,
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-15T00:00:00Z',
    ...overrides,
  };
}

describe('registerReimbursement', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('bloquea el reembolso cuando supera el saldo pendiente (700) y no escribe nada', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: { data: null, error: null },
    });

    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 701)).rejects.toThrow(
      'El reembolso no puede superar el saldo pendiente de 700.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('bloquea también reembolsar más que el gasto aprobado aunque el saldo lo permitiera', async () => {
    // Acuerdo con saldo 1200 pero invertido 1200: pedir 1201 supera el saldo.
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement({ reimbursed_value: 0, balance_value: 1200 }), error: null },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 1201)).rejects.toThrow(
      'El reembolso no puede superar el saldo pendiente de 1200.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('permite un reembolso parcial: 500 de 700 deja saldo 200 y sigue activo', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: { data: agreement({ reimbursed_value: 1000, balance_value: 200 }), error: null },
    });

    const result = await registerReimbursement(COMPANY_ID, 'agreement-1', 500);
    expect(result.reimbursed_value).toBe(1000);
    expect(result.balance_value).toBe(200);

    const updates = callsTo(mock, 'reimbursement_agreements', 'update');
    expect(updates).toHaveLength(1);
    const payload = updates[0].args[0] as Record<string, unknown>;
    expect(payload.reimbursed_value).toBe(1000);
    expect(payload.balance_value).toBe(200);
    expect(payload.status).toBe('active');
  });

  it('al reembolsar el saldo completo el acuerdo pasa a fully_reimbursed', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: {
        data: agreement({ reimbursed_value: 1200, balance_value: 0, status: 'fully_reimbursed' }),
        error: null,
      },
    });

    const result = await registerReimbursement(COMPANY_ID, 'agreement-1', 700);
    expect(result.balance_value).toBe(0);
    expect(result.status).toBe('fully_reimbursed');

    const payload = callsTo(mock, 'reimbursement_agreements', 'update')[0].args[0] as Record<
      string,
      unknown
    >;
    expect(payload.status).toBe('fully_reimbursed');
  });

  it('rechaza montos de 0 o negativos', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 0)).rejects.toThrow(
      'El valor del reembolso debe ser mayor que 0.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('no permite reembolsar un acuerdo que ya no está activo', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: {
        data: agreement({ reimbursed_value: 1200, balance_value: 0, status: 'fully_reimbursed' }),
        error: null,
      },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 100)).rejects.toThrow(
      'Solo se puede reembolsar un acuerdo activo.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });
});

describe('createReimbursementAgreement', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('crea el acuerdo con saldo igual a lo invertido y estado activo', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project(), error: null },
    });
    mock.results.set('reimbursement_agreements', {
      single: { data: agreement({ reimbursed_value: 0, balance_value: 1200 }), error: null },
    });

    const result = await createReimbursementAgreement(COMPANY_ID, 'repair-1', {
      rental_contract_id: 'rental-1',
      recipient_id: 'tenant-1',
      invested_value: 1200,
      expected_recovery_date: '2026-06-30',
      terms: null,
    });

    expect(result.balance_value).toBe(1200);
    const inserts = callsTo(mock, 'reimbursement_agreements', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.invested_value).toBe(1200);
    expect(payload.reimbursed_value).toBe(0);
    expect(payload.balance_value).toBe(1200);
    expect(payload.status).toBe('active');
    expect(payload.recipient_id).toBe('tenant-1');
  });

  it('bloquea crear un acuerdo por más que el valor aprobado del gasto (1200)', async () => {
    mock.results.set('repair_projects', {
      maybeSingle: { data: project({ approved_value: 1200 }), error: null },
    });
    mock.results.set('reimbursement_agreements', {
      single: { data: null, error: null },
    });

    await expect(
      createReimbursementAgreement(COMPANY_ID, 'repair-1', {
        rental_contract_id: 'rental-1',
        recipient_id: 'tenant-1',
        invested_value: 1500,
        expected_recovery_date: null,
        terms: null,
      }),
    ).rejects.toThrow('El valor a reembolsar no puede superar el valor aprobado del gasto.');
    expect(callsTo(mock, 'reimbursement_agreements', 'insert')).toHaveLength(0);
  });
});
