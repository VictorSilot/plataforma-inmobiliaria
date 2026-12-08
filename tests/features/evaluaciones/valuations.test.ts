import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  approveValuation,
  createValuation,
  getValuation,
  listValuations,
  listValuationsByProperty,
  markValuationDelivered,
  saveCalculation,
  updateConclusion,
} from '../../../src/features/evaluaciones/services/valuations';
import type { Comparable, Valuation } from '../../../src/features/evaluaciones/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: mock.from }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_VALUATION: Valuation = {
  id: 'val-1',
  company_id: 'comp-1',
  property_id: 'prop-1',
  requester_id: 'req-1',
  appraiser_id: null,
  purpose: 'sale',
  method: 'comparative',
  market_data: {},
  conclusion_value: 453333.33,
  conclusion_notes: null,
  status: 'done',
  pdf_storage_path: null,
  requested_at: '2026-12-08T10:00:00Z',
  delivered_at: null,
  approved_by: null,
  approved_at: null,
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

const SEED_COMPARABLES: Comparable[] = [
  {
    id: 'c1', company_id: 'comp-1', valuation_id: 'val-1', property_id: null,
    source: 'portal', address_neighborhood: 'Centro', address_city: 'Campo Grande',
    type: 'apartment', total_area_m2: 80, built_area_m2: 70, bedrooms: 2, condition: 'good',
    value: 430000, value_per_m2: 6142.86, reference_date: '2026-11-20', source_url: null,
    notes: null, created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z',
  },
  {
    id: 'c2', company_id: 'comp-1', valuation_id: 'val-1', property_id: null,
    source: 'internal', address_neighborhood: 'Centro', address_city: 'Campo Grande',
    type: 'apartment', total_area_m2: 95, built_area_m2: 90, bedrooms: 3, condition: 'regular',
    value: 470000, value_per_m2: 5222.22, reference_date: '2026-11-05', source_url: null,
    notes: null, created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z',
  },
  {
    id: 'c3', company_id: 'comp-1', valuation_id: 'val-1', property_id: null,
    source: 'broker', address_neighborhood: 'Centro', address_city: 'Campo Grande',
    type: 'apartment', total_area_m2: 85, built_area_m2: 80, bedrooms: 2, condition: 'excellent',
    value: 460000, value_per_m2: 5750, reference_date: '2026-11-28', source_url: null,
    notes: null, created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z',
  },
];

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
});

describe('createValuation', () => {
  it('crea la evaluación en estado solicitada con los datos del formulario', async () => {
    mock.results.set('valuations', { single: { data: DEMO_VALUATION, error: null } });
    const valuation = await createValuation('comp-1', {
      property_id: 'prop-1',
      requester_id: 'req-1',
      appraiser_id: null,
      purpose: 'sale',
      method: 'comparative',
      indice_referencia: 'Indice de ejemplo',
      fuente_datos_mercado: 'Base interna',
      conclusion_notes: null,
    });
    expect(valuation.id).toBe('val-1');
    const insert = mock.calls.find((c) => c.table === 'valuations' && c.method === 'insert');
    expect(insert).toBeDefined();
    const row = insert?.args[0] as Record<string, unknown>;
    expect(row.company_id).toBe('comp-1');
    expect(row.requester_id).toBe('req-1');
    expect(row.purpose).toBe('sale');
    expect(row.status).toBe('requested');
    expect(row.market_data).toEqual({
      indice_referencia: 'Indice de ejemplo',
      fuente_datos_mercado: 'Base interna',
    });
  });
});

describe('listValuations / getValuation', () => {
  beforeEach(() => {
    mock.results.set('valuations', {
      default: { data: [DEMO_VALUATION], error: null },
      maybeSingle: { data: DEMO_VALUATION, error: null },
    });
    mock.results.set('properties', { default: { data: [], error: null } });
    mock.results.set('contacts', {
      default: { data: [{ id: 'req-1', full_name: 'Propietaria de Prueba Uno' }], error: null },
    });
    mock.results.set('comparables', { default: { data: [], error: null } });
  });

  it('lista las evaluaciones con el solicitante resuelto', async () => {
    const valuations = await listValuations('comp-1');
    expect(valuations).toHaveLength(1);
    expect(valuations[0].requester_name).toBe('Propietaria de Prueba Uno');
    expect(valuations[0].property_title).toBeNull();
    const eq = mock.calls.find((c) => c.table === 'valuations' && c.method === 'eq');
    expect(eq?.args).toEqual(['company_id', 'comp-1']);
  });

  it('filtra por inmueble para el historial de la propiedad', async () => {
    await listValuationsByProperty('comp-1', 'prop-1');
    const propertyFilter = mock.calls.find(
      (c) => c.table === 'valuations' && c.method === 'eq' && c.args[0] === 'property_id',
    );
    expect(propertyFilter?.args).toEqual(['property_id', 'prop-1']);
  });

  it('devuelve una evaluación por id o null si no existe', async () => {
    const found = await getValuation('comp-1', 'val-1');
    expect(found?.id).toBe('val-1');
    mock.results.set('valuations', { maybeSingle: { data: null, error: null } });
    const missing = await getValuation('comp-1', 'val-inexistente');
    expect(missing).toBeNull();
  });
});

describe('saveCalculation', () => {
  it('guarda la memoria de cálculo y fija el estimado como valor concluido', async () => {
    const result = await saveCalculation('comp-1', { ...DEMO_VALUATION, conclusion_value: null }, SEED_COMPARABLES, [
      { comparableId: 'c1', adjustmentAmount: 10000, adjustmentReason: 'Reforma en la cocina' },
      { comparableId: 'c2', adjustmentAmount: -15000, adjustmentReason: 'Estado regular' },
      { comparableId: 'c3', adjustmentAmount: 5000, adjustmentReason: 'Varanda gourmet' },
    ]);
    // 440.000 + 455.000 + 465.000 = 1.360.000; / 3 = 453.333,33
    expect(result.estimate).toBe(453333.33);

    const deleteCall = mock.calls.find((c) => c.table === 'valuation_items' && c.method === 'delete');
    expect(deleteCall).toBeDefined();
    const insert = mock.calls.find((c) => c.table === 'valuation_items' && c.method === 'insert');
    const rows = insert?.args[0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(3);
    expect(rows[0].adjusted_value).toBe(440000);
    expect(rows[0].factor).toBe(1.0233);
    expect(rows[1].adjusted_value).toBe(455000);
    expect(rows[2].adjusted_value).toBe(465000);
    const update = mock.calls.find((c) => c.table === 'valuations' && c.method === 'update');
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload.conclusion_value).toBe(453333.33);
    expect(payload.status).toBe('done');
  });

  it('rechaza el cálculo si un comparable no tiene fuente y no toca la base', async () => {
    const withoutSource = { ...SEED_COMPARABLES[0], source: null as unknown as Comparable['source'] };
    await expect(
      saveCalculation('comp-1', DEMO_VALUATION, [withoutSource], [
        { comparableId: 'c1', adjustmentAmount: 0, adjustmentReason: null },
      ]),
    ).rejects.toThrow(/sin fuente/);
    expect(mock.calls).toHaveLength(0);
  });

  it('rechaza el cálculo sin comparables y no toca la base', async () => {
    await expect(saveCalculation('comp-1', DEMO_VALUATION, [], [])).rejects.toThrow(/No hay comparables/);
    expect(mock.calls).toHaveLength(0);
  });
});

describe('approveValuation', () => {
  it('aprueba con aprobador y fecha cuando la evaluación está concluida', async () => {
    await approveValuation(DEMO_VALUATION, 'user-1');
    const update = mock.calls.find((c) => c.table === 'valuations' && c.method === 'update');
    expect(update).toBeDefined();
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload.approved_by).toBe('user-1');
    expect(typeof payload.approved_at).toBe('string');
  });

  it('rechaza aprobar sin aprobador (la IA nunca aprueba: no hay camino sin humano)', async () => {
    await expect(approveValuation(DEMO_VALUATION, '')).rejects.toThrow(/profesional responsable/);
    expect(mock.calls).toHaveLength(0);
  });

  it('rechaza aprobar sin valor concluido', async () => {
    await expect(
      approveValuation({ ...DEMO_VALUATION, conclusion_value: null }, 'user-1'),
    ).rejects.toThrow(/sin valor concluido/);
    expect(mock.calls).toHaveLength(0);
  });

  it('rechaza aprobar una evaluación que no está concluida', async () => {
    await expect(
      approveValuation({ ...DEMO_VALUATION, status: 'in_progress' }, 'user-1'),
    ).rejects.toThrow(/concluida/);
    expect(mock.calls).toHaveLength(0);
  });
});

describe('markValuationDelivered', () => {
  it('rechaza entregar un PTAM en borrador', async () => {
    await expect(markValuationDelivered(DEMO_VALUATION)).rejects.toThrow(/borrador/);
    expect(mock.calls).toHaveLength(0);
  });

  it('marca como entregada una evaluación aprobada', async () => {
    await markValuationDelivered({ ...DEMO_VALUATION, approved_at: '2026-12-08T15:00:00Z' });
    const update = mock.calls.find((c) => c.table === 'valuations' && c.method === 'update');
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload.status).toBe('delivered');
    expect(typeof payload.delivered_at).toBe('string');
  });
});

describe('updateConclusion', () => {
  it('cambiar el valor concluido de una evaluación aprobada limpia la aprobación', async () => {
    const approved = {
      ...DEMO_VALUATION,
      approved_by: 'user-1',
      approved_at: '2026-12-08T15:00:00Z',
    };
    await updateConclusion(approved, { conclusion_value: 460000, conclusion_notes: 'Ajuste del evaluador.' });
    const update = mock.calls.find((c) => c.table === 'valuations' && c.method === 'update');
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload.conclusion_value).toBe(460000);
    expect(payload.approved_by).toBeNull();
    expect(payload.approved_at).toBeNull();
  });

  it('mantiene la aprobación si el valor concluido no cambia', async () => {
    const approved = {
      ...DEMO_VALUATION,
      approved_by: 'user-1',
      approved_at: '2026-12-08T15:00:00Z',
    };
    await updateConclusion(approved, { conclusion_value: 453333.33, conclusion_notes: 'Misma conclusión.' });
    const update = mock.calls.find((c) => c.table === 'valuations' && c.method === 'update');
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload.approved_by).toBeUndefined();
    expect(payload.approved_at).toBeUndefined();
  });
});
