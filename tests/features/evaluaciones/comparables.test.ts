import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  createComparable,
  deleteComparable,
  linkComparableToValuation,
  listComparables,
  unlinkComparable,
  updateComparable,
} from '../../../src/features/evaluaciones/services/comparables';
import { comparableSchema } from '../../../src/features/evaluaciones/validation';
import type { Comparable } from '../../../src/features/evaluaciones/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({ from: mock.from }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_COMPARABLE: Comparable = {
  id: 'c1',
  company_id: 'comp-1',
  valuation_id: null,
  property_id: null,
  source: 'portal',
  address_neighborhood: 'Centro',
  address_city: 'Campo Grande',
  type: 'apartment',
  total_area_m2: 80,
  built_area_m2: 70,
  bedrooms: 2,
  condition: 'good',
  value: 430000,
  value_per_m2: 6142.86,
  reference_date: '2026-11-20',
  source_url: null,
  notes: null,
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
});

describe('listComparables', () => {
  it('aplica los filtros de barrio, tipo, área, dormitorios, estado, valor y fecha', async () => {
    mock.results.set('comparables', { default: { data: [DEMO_COMPARABLE], error: null } });
    const comparables = await listComparables('comp-1', {
      neighborhood: 'Centro',
      type: 'apartment',
      minArea: 70,
      maxArea: 100,
      bedrooms: 2,
      condition: 'good',
      minValue: 400000,
      maxValue: 500000,
      referenceDateFrom: '2026-11-01',
      referenceDateTo: '2026-11-30',
      libraryOnly: true,
    });
    expect(comparables).toHaveLength(1);
    const calls = mock.calls.filter((c) => c.table === 'comparables');
    const has = (method: string, firstArg: unknown) =>
      calls.some((c) => c.method === method && c.args[0] === firstArg);
    expect(has('ilike', 'address_neighborhood')).toBe(true);
    expect(has('eq', 'type')).toBe(true);
    expect(has('eq', 'bedrooms')).toBe(true);
    expect(has('eq', 'condition')).toBe(true);
    expect(has('gte', 'total_area_m2')).toBe(true);
    expect(has('lte', 'total_area_m2')).toBe(true);
    expect(has('gte', 'value')).toBe(true);
    expect(has('lte', 'value')).toBe(true);
    expect(has('gte', 'reference_date')).toBe(true);
    expect(has('lte', 'reference_date')).toBe(true);
    expect(has('is', 'valuation_id')).toBe(true);
  });

  it('sin libraryOnly no filtra por valuation_id', async () => {
    mock.results.set('comparables', { default: { data: [], error: null } });
    await listComparables('comp-1', {});
    const isCall = mock.calls.find((c) => c.table === 'comparables' && c.method === 'is');
    expect(isCall).toBeUndefined();
  });
});

describe('createComparable', () => {
  it('crea el comparable con fuente y calcula el valor por m²', async () => {
    mock.results.set('comparables', { single: { data: DEMO_COMPARABLE, error: null } });
    const comparable = await createComparable('comp-1', {
      valuation_id: null,
      property_id: null,
      source: 'portal',
      address_neighborhood: 'Centro',
      address_city: 'Campo Grande',
      type: 'apartment',
      total_area_m2: 80,
      built_area_m2: 70,
      bedrooms: 2,
      condition: 'good',
      value: 430000,
      reference_date: '2026-11-20',
      source_url: null,
      notes: null,
    });
    expect(comparable.id).toBe('c1');
    const insert = mock.calls.find((c) => c.table === 'comparables' && c.method === 'insert');
    const row = insert?.args[0] as Record<string, unknown>;
    expect(row.source).toBe('portal');
    expect(row.value).toBe(430000);
    // 430000 / 70 = 6.142,86 (área construida)
    expect(row.value_per_m2).toBe(6142.86);
    expect(row.valuation_id).toBeNull();
  });
});

describe('updateComparable', () => {
  it('actualiza sin tocar company_id y recalcula el valor por m²', async () => {
    mock.results.set('comparables', { single: { data: DEMO_COMPARABLE, error: null } });
    await updateComparable('c1', {
      valuation_id: null,
      property_id: null,
      source: 'portal',
      address_neighborhood: 'Centro',
      address_city: 'Campo Grande',
      type: 'apartment',
      total_area_m2: 90,
      built_area_m2: 90,
      bedrooms: 2,
      condition: 'good',
      value: 450000,
      reference_date: '2026-11-20',
      source_url: null,
      notes: null,
    });
    const update = mock.calls.find((c) => c.table === 'comparables' && c.method === 'update');
    const row = update?.args[0] as Record<string, unknown>;
    expect('company_id' in row).toBe(false);
    expect(row.value_per_m2).toBe(5000);
  });
});

describe('linkComparableToValuation / unlinkComparable', () => {
  it('vincula un comparable de la biblioteca a una evaluación', async () => {
    await linkComparableToValuation('c1', 'val-1');
    const update = mock.calls.find((c) => c.table === 'comparables' && c.method === 'update');
    expect(update?.args[0]).toEqual({ valuation_id: 'val-1' });
  });

  it('desvincula un comparable y lo devuelve a la biblioteca', async () => {
    await unlinkComparable('c1');
    const update = mock.calls.find((c) => c.table === 'comparables' && c.method === 'update');
    expect(update?.args[0]).toEqual({ valuation_id: null });
  });
});

describe('deleteComparable', () => {
  it('borra un comparable de la biblioteca sin uso', async () => {
    await deleteComparable(DEMO_COMPARABLE);
    const del = mock.calls.find((c) => c.table === 'comparables' && c.method === 'delete');
    expect(del).toBeDefined();
  });

  it('rechaza borrar un comparable vinculado a una evaluación', async () => {
    const linked = { ...DEMO_COMPARABLE, valuation_id: 'val-1' };
    await expect(deleteComparable(linked)).rejects.toThrow(/desvincúlalo/);
    expect(mock.calls).toHaveLength(0);
  });
});

describe('comparableSchema', () => {
  it('rechaza un comparable sin fuente', () => {
    const parsed = comparableSchema.safeParse({
      valuation_id: null,
      property_id: null,
      address_neighborhood: 'Centro',
      value: 430000,
    });
    expect(parsed.success).toBe(false);
  });

  it('rechaza un valor menor o igual a 0', () => {
    const parsed = comparableSchema.safeParse({ source: 'portal', value: 0 });
    expect(parsed.success).toBe(false);
  });

  it('acepta un comparable completo con fuente', () => {
    const parsed = comparableSchema.safeParse({
      valuation_id: null,
      property_id: null,
      source: 'registry',
      address_neighborhood: 'Centro',
      address_city: 'Campo Grande',
      type: 'apartment',
      total_area_m2: 80,
      built_area_m2: 70,
      bedrooms: 2,
      condition: 'good',
      value: 430000,
      reference_date: '2026-11-20',
      source_url: null,
      notes: null,
    });
    expect(parsed.success).toBe(true);
  });
});
