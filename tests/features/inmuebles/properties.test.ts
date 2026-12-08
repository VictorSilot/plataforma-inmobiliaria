import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  applyPropertyFilters,
  changePropertyStatus,
  createProperty,
  listProperties,
  updateProperty,
  type PropertyQueryBuilder,
} from '@/features/inmuebles/services/properties';
import type { Property } from '@/features/inmuebles/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function baseProperty(overrides: Partial<Property> = {}): Property {
  return {
    id: 'prop-1',
    company_id: COMPANY_ID,
    code: 'APT-0001',
    title: 'Apartamento de prueba',
    description: null,
    type: 'apartment',
    purpose: 'sale',
    status: 'capture',
    condition: 'good',
    owner_id: 'owner-1',
    address_street: null,
    address_number: null,
    address_complement: null,
    address_neighborhood: 'Centro',
    address_city: 'Campo Grande',
    address_state: 'MS',
    address_zip_code: null,
    latitude: null,
    longitude: null,
    registration_number: null,
    iptu_number: null,
    iptu_value: null,
    total_area_m2: 85,
    built_area_m2: 78,
    bedrooms: 2,
    suites: 1,
    bathrooms: 2,
    garages: 1,
    features: {},
    sale_price: 430000,
    rent_price: 2800,
    condo_fee: 450,
    negotiation_terms: {},
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

/** Constructor falso que solo registra las llamadas (para applyPropertyFilters). */
function recordingBuilder() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder = {} as PropertyQueryBuilder;
  for (const method of ['eq', 'ilike', 'gte', 'lte', 'or', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  return { builder, calls };
}

describe('applyPropertyFilters', () => {
  it('aplica tipo, estado, barrio y ciudad', () => {
    const { builder, calls } = recordingBuilder();
    applyPropertyFilters(builder, {
      type: 'apartment',
      status: 'available',
      neighborhood: 'Centro',
      city: 'Campo Grande',
    });
    expect(calls).toContainEqual({ method: 'eq', args: ['type', 'apartment'] });
    expect(calls).toContainEqual({ method: 'eq', args: ['status', 'available'] });
    expect(calls).toContainEqual({ method: 'ilike', args: ['address_neighborhood', '%Centro%'] });
    expect(calls).toContainEqual({ method: 'ilike', args: ['address_city', '%Campo Grande%'] });
  });

  it('aplica el rango de valor a venta y a alquiler a la vez', () => {
    const { builder, calls } = recordingBuilder();
    applyPropertyFilters(builder, { minValue: 100000, maxValue: 500000 });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['sale_price.gte.100000,rent_price.gte.100000'],
    });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['sale_price.lte.500000,rent_price.lte.500000'],
    });
  });

  it('sin filtros solo ordena por actualización', () => {
    const { builder, calls } = recordingBuilder();
    applyPropertyFilters(builder, {});
    expect(calls).toEqual([{ method: 'order', args: ['updated_at', { ascending: false }] }]);
  });
});

describe('listProperties', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('filtra por empresa y por tipo, y devuelve la lista', async () => {
    const rows = [baseProperty(), baseProperty({ id: 'prop-2', code: 'CAS-0002' })];
    mock.results.set('properties', { default: { data: rows, error: null } });
    const result = await listProperties(COMPANY_ID, { type: 'apartment' });
    expect(result).toEqual(rows);
    expect(callsTo(mock, 'properties', 'eq')).toContainEqual({
      table: 'properties',
      method: 'eq',
      args: ['company_id', COMPANY_ID],
    });
    expect(callsTo(mock, 'properties', 'eq')).toContainEqual({
      table: 'properties',
      method: 'eq',
      args: ['type', 'apartment'],
    });
  });
});

describe('createProperty', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('genera un código automático con el prefijo del tipo cuando no se informa', async () => {
    const created = baseProperty({ code: 'APT-1234' });
    mock.results.set('properties', { single: { data: created, error: null } });
    const result = await createProperty(COMPANY_ID, {
      title: 'Apartamento de prueba',
      type: 'apartment',
      purpose: 'sale',
    });
    expect(result.code).toBe('APT-1234');
    const inserts = callsTo(mock, 'properties', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.company_id).toBe(COMPANY_ID);
    expect(payload.title).toBe('Apartamento de prueba');
    expect(String(payload.code)).toMatch(/^APT-\d{4}$/);
    expect(payload.status).toBe('capture');
    expect(payload.address_city).toBe('Campo Grande');
    expect(payload.address_state).toBe('MS');
  });

  it('propaga el error de Supabase (p. ej. código duplicado)', async () => {
    mock.results.set('properties', {
      single: { data: null, error: { message: 'duplicate key value' } },
    });
    await expect(
      createProperty(COMPANY_ID, { code: 'APT-0001', title: 'X', type: 'apartment', purpose: 'sale' }),
    ).rejects.toThrow('duplicate key value');
  });
});

describe('changePropertyStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('actualiza el estado y registra el cambio en property_history', async () => {
    const current = baseProperty({ status: 'capture' });
    const updated = baseProperty({ status: 'available' });
    mock.results.set('properties', {
      maybeSingle: { data: current, error: null },
      single: { data: updated, error: null },
    });
    mock.results.set('property_history', {
      single: { data: { id: 'hist-1' }, error: null },
    });

    const result = await changePropertyStatus(COMPANY_ID, 'prop-1', 'available', 'user-1');
    expect(result.status).toBe('available');

    const updates = callsTo(mock, 'properties', 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].args[0]).toEqual({ status: 'available' });

    const historyInserts = callsTo(mock, 'property_history', 'insert');
    expect(historyInserts).toHaveLength(1);
    const event = historyInserts[0].args[0] as Record<string, unknown>;
    expect(event.event_type).toBe('status_change');
    expect(event.old_value).toBe('capture');
    expect(event.new_value).toBe('available');
    expect(event.user_id).toBe('user-1');
    expect(event.property_id).toBe('prop-1');
  });

  it('no escribe nada si el estado ya es el pedido', async () => {
    const current = baseProperty({ status: 'available' });
    mock.results.set('properties', { maybeSingle: { data: current, error: null } });
    const result = await changePropertyStatus(COMPANY_ID, 'prop-1', 'available');
    expect(result.status).toBe('available');
    expect(callsTo(mock, 'properties', 'update')).toHaveLength(0);
    expect(callsTo(mock, 'property_history', 'insert')).toHaveLength(0);
  });
});

describe('updateProperty', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('registra un evento price_change cuando cambia el precio de venta', async () => {
    const current = baseProperty({ sale_price: 430000, rent_price: 2800 });
    const updated = baseProperty({ sale_price: 450000, rent_price: 2800 });
    mock.results.set('properties', {
      maybeSingle: { data: current, error: null },
      single: { data: updated, error: null },
    });
    mock.results.set('property_history', {
      single: { data: { id: 'hist-2' }, error: null },
    });

    const result = await updateProperty(
      COMPANY_ID,
      'prop-1',
      { sale_price: 450000 },
      'user-1',
    );
    expect(result.sale_price).toBe(450000);

    const historyInserts = callsTo(mock, 'property_history', 'insert');
    expect(historyInserts).toHaveLength(1);
    const event = historyInserts[0].args[0] as Record<string, unknown>;
    expect(event.event_type).toBe('price_change');
    expect(String(event.description)).toContain('450');
  });

  it('no registra historial cuando no cambia ningún precio', async () => {
    const current = baseProperty();
    mock.results.set('properties', {
      maybeSingle: { data: current, error: null },
      single: { data: current, error: null },
    });
    await updateProperty(COMPANY_ID, 'prop-1', { bedrooms: 3 });
    expect(callsTo(mock, 'property_history', 'insert')).toHaveLength(0);
  });
});
