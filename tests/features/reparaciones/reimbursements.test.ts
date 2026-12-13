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

/** Acordo do seed: investido 1200, reembolsado 500, saldo 700. */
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
    title: 'Melhoria da cozinha',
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

  it('bloqueia o reembolso quando supera o saldo pendente (700) e não escreve nada', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: { data: null, error: null },
    });

    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 701)).rejects.toThrow(
      'O reembolso não pode ultrapassar o saldo pendente de 700.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('bloqueia também reembolsar mais que o gasto aprovado embora o saldo o permitisse', async () => {
    // Acordo com saldo 1200 mas investido 1200: pedir 1201 supera o saldo.
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement({ reimbursed_value: 0, balance_value: 1200 }), error: null },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 1201)).rejects.toThrow(
      'O reembolso não pode ultrapassar o saldo pendente de 1200.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('permite um reembolso parcial: 500 de 700 deixa saldo 200 e continua ativo', async () => {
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

  it('ao reembolsar o saldo completo o acordo passa a fully_reimbursed', async () => {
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

  it('rejeita valores de 0 ou negativos', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: { data: agreement(), error: null },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 0)).rejects.toThrow(
      'O valor do reembolso deve ser maior que 0.',
    );
    expect(callsTo(mock, 'reimbursement_agreements', 'update')).toHaveLength(0);
  });

  it('não permite reembolsar um acordo que já não está ativo', async () => {
    mock.results.set('reimbursement_agreements', {
      maybeSingle: {
        data: agreement({ reimbursed_value: 1200, balance_value: 0, status: 'fully_reimbursed' }),
        error: null,
      },
      single: { data: null, error: null },
    });
    await expect(registerReimbursement(COMPANY_ID, 'agreement-1', 100)).rejects.toThrow(
      'Só é possível reembolsar um acordo ativo.',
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

  it('cria o acordo com saldo igual ao investido e estado ativo', async () => {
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

  it('bloqueia criar um acordo por mais que o valor aprovado do gasto (1200)', async () => {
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
    ).rejects.toThrow('O valor a reembolsar não pode ultrapassar o valor aprovado do gasto.');
    expect(callsTo(mock, 'reimbursement_agreements', 'insert')).toHaveLength(0);
  });
});
