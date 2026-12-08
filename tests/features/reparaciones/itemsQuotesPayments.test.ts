import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import { createRepairItem } from '@/features/reparaciones/services/items';
import { createRepairQuote, setRepairQuoteStatus } from '@/features/reparaciones/services/quotes';
import { registerRepairPayment } from '@/features/reparaciones/services/payments';
import type { RepairPayment, RepairQuote } from '@/features/reparaciones/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

describe('createRepairItem', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('calcula el total de la línea (cantidad × valor unitario)', async () => {
    const created = {
      id: 'item-1',
      company_id: COMPANY_ID,
      repair_project_id: 'repair-1',
      description: 'Pintura de la cocina',
      quantity: 2,
      unit_value: 400,
      total_value: 800,
      status: 'pending',
      supplier_id: null,
      created_at: '2026-02-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
    };
    mock.results.set('repair_items', { single: { data: created, error: null } });

    const result = await createRepairItem(COMPANY_ID, 'repair-1', {
      description: 'Pintura de la cocina',
      quantity: 2,
      unit_value: 400,
      supplier_id: null,
    });
    expect(result.total_value).toBe(800);

    const payload = callsTo(mock, 'repair_items', 'insert')[0].args[0] as Record<string, unknown>;
    expect(payload.total_value).toBe(800);
    expect(payload.status).toBe('pending');
  });

  it('sin valor unitario el total queda en null', async () => {
    mock.results.set('repair_items', {
      single: {
        data: {
          id: 'item-2',
          company_id: COMPANY_ID,
          repair_project_id: 'repair-1',
          description: 'Mano de obra',
          quantity: 1,
          unit_value: null,
          total_value: null,
          status: 'pending',
          supplier_id: null,
          created_at: '2026-02-01T00:00:00Z',
          updated_at: '2026-02-01T00:00:00Z',
        },
        error: null,
      },
    });

    const result = await createRepairItem(COMPANY_ID, 'repair-1', {
      description: 'Mano de obra',
      quantity: 1,
      unit_value: null,
      supplier_id: null,
    });
    expect(result.total_value).toBeNull();
  });
});

describe('createRepairQuote', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('crea el presupuesto pendiente y marca el proyecto como presupuestado', async () => {
    const created: RepairQuote = {
      id: 'quote-1',
      company_id: COMPANY_ID,
      repair_project_id: 'repair-1',
      supplier_id: null,
      value: 1200,
      valid_until: '2026-03-31',
      document_storage_path: null,
      status: 'pending',
      notes: null,
      created_at: '2026-02-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
    };
    mock.results.set('repair_quotes', { single: { data: created, error: null } });
    mock.results.set('repair_projects', {
      maybeSingle: { data: { id: 'repair-1', status: 'planned' }, error: null },
      default: { data: null, error: null },
    });

    const { quote, documentUploaded } = await createRepairQuote(COMPANY_ID, 'repair-1', {
      supplier_id: null,
      value: 1200,
      valid_until: '2026-03-31',
      notes: null,
    });
    expect(quote.status).toBe('pending');
    expect(documentUploaded).toBe(false);

    const projectUpdates = callsTo(mock, 'repair_projects', 'update');
    expect(projectUpdates).toHaveLength(1);
    expect((projectUpdates[0].args[0] as Record<string, unknown>).status).toBe('quoted');
  });

  it('no cambia el estado de un presupuesto que ya no está pendiente', async () => {
    mock.results.set('repair_quotes', {
      maybeSingle: {
        data: {
          id: 'quote-1',
          company_id: COMPANY_ID,
          repair_project_id: 'repair-1',
          supplier_id: null,
          value: 1200,
          valid_until: null,
          document_storage_path: null,
          status: 'approved',
          notes: null,
          created_at: '2026-02-01T00:00:00Z',
          updated_at: '2026-02-01T00:00:00Z',
        },
        error: null,
      },
      single: { data: null, error: null },
    });
    await expect(setRepairQuoteStatus(COMPANY_ID, 'quote-1', 'rejected')).rejects.toThrow(
      'Solo se puede cambiar el estado de un presupuesto pendiente.',
    );
    expect(callsTo(mock, 'repair_quotes', 'update')).toHaveLength(0);
  });
});

describe('registerRepairPayment', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('registra el pago manual y actualiza el valor real del proyecto a la suma de pagos', async () => {
    const created: RepairPayment = {
      id: 'payment-1',
      company_id: COMPANY_ID,
      repair_project_id: 'repair-1',
      paid_at: '2026-02-15T12:00:00.000Z',
      value: 1200,
      payment_method: 'bank_transfer',
      paid_by: '22222222-2222-2222-2222-222222222222',
      receipt_storage_path: null,
      financial_transaction_id: null,
      created_at: '2026-02-15T00:00:00Z',
      updated_at: '2026-02-15T00:00:00Z',
    };
    mock.results.set('repair_payments', {
      single: { data: created, error: null },
      default: { data: [created], error: null },
    });

    const { payment } = await registerRepairPayment(
      COMPANY_ID,
      'repair-1',
      { paid_at: '2026-02-15', value: 1200, payment_method: 'bank_transfer' },
      '22222222-2222-2222-2222-222222222222',
    );
    expect(payment.value).toBe(1200);

    const inserts = callsTo(mock, 'repair_payments', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.value).toBe(1200);
    expect(payload.payment_method).toBe('bank_transfer');
    expect(payload.financial_transaction_id).toBeNull();

    const projectUpdates = callsTo(mock, 'repair_projects', 'update');
    expect(projectUpdates).toHaveLength(1);
    expect((projectUpdates[0].args[0] as Record<string, unknown>).actual_value).toBe(1200);
  });
});
