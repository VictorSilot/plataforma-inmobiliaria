import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import { createCapture, listCaptures, updateCaptureStatus } from '@/features/inmuebles/services/captures';
import type { Property } from '@/features/inmuebles/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function propertyWithOwner(overrides: Partial<Property> = {}): Property {
  return {
    id: 'prop-1',
    company_id: COMPANY_ID,
    code: 'APT-0001',
    title: 'Apartamento de prueba',
    description: null,
    type: 'apartment',
    purpose: 'sale',
    status: 'available',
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
    sale_price: 450000,
    rent_price: null,
    condo_fee: null,
    negotiation_terms: {},
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const baseInput = {
  property_id: 'prop-1',
  broker_id: 'broker-user-1',
  owner_id: 'owner-1',
  capture_date: '2026-12-08',
};

describe('createCapture', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    mock.results.set('properties', {
      maybeSingle: { data: propertyWithOwner(), error: null },
    });
    mock.results.set('captures', {
      single: {
        data: { id: 'cap-1', ...baseInput, status: 'active', exclusivity: 'non_exclusive' },
        error: null,
      },
    });
  });

  it('crea la captación con el corredor (profiles.id) y sin comisión por defecto', async () => {
    const result = await createCapture(COMPANY_ID, baseInput);
    expect(result.status).toBe('active');
    const inserts = callsTo(mock, 'captures', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(payload.broker_id).toBe('broker-user-1');
    expect(payload.owner_id).toBe('owner-1');
    expect(payload.commission_percent).toBeNull();
    expect(payload.exclusivity).toBe('non_exclusive');
  });

  it('rechaza la captación si el inmueble no tiene propietario', async () => {
    mock.results.set('properties', {
      maybeSingle: { data: propertyWithOwner({ owner_id: null }), error: null },
    });
    await expect(createCapture(COMPANY_ID, baseInput)).rejects.toThrow(
      'no tiene propietario registrado',
    );
    expect(callsTo(mock, 'captures', 'insert')).toHaveLength(0);
  });

  it('rechaza vigencia con fin anterior al inicio', async () => {
    await expect(
      createCapture(COMPANY_ID, { ...baseInput, start_date: '2026-12-10', end_date: '2026-12-01' }),
    ).rejects.toThrow('fin de vigencia');
    expect(callsTo(mock, 'captures', 'insert')).toHaveLength(0);
  });

  it('rechaza comisión fuera de 0–100 %', async () => {
    await expect(
      createCapture(COMPANY_ID, { ...baseInput, commission_percent: 150 }),
    ).rejects.toThrow('entre 0 y 100');
    expect(callsTo(mock, 'captures', 'insert')).toHaveLength(0);
  });

  it('rechaza la captación sin corredor', async () => {
    await expect(createCapture(COMPANY_ID, { ...baseInput, broker_id: '' })).rejects.toThrow(
      'corredor captador',
    );
  });
});

describe('listCaptures', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('resuelve los nombres de inmueble, propietario y corredor', async () => {
    mock.results.set('captures', {
      default: {
        data: [
          {
            id: 'cap-1',
            company_id: COMPANY_ID,
            property_id: 'prop-1',
            broker_id: 'broker-user-1',
            owner_id: 'owner-1',
            capture_date: '2026-12-08',
            status: 'active',
            exclusivity: 'exclusive',
            commission_percent: null,
          },
        ],
        error: null,
      },
    });
    mock.results.set('properties', {
      default: { data: [{ id: 'prop-1', title: 'Apartamento de prueba', code: 'APT-0001' }], error: null },
    });
    mock.results.set('contacts', {
      default: { data: [{ id: 'owner-1', full_name: 'Propietaria Uno' }], error: null },
    });
    mock.results.set('profiles', {
      default: { data: [{ id: 'broker-user-1', full_name: 'Carlos Corretor' }], error: null },
    });

    const result = await listCaptures(COMPANY_ID);
    expect(result).toHaveLength(1);
    expect(result[0].property_title).toBe('Apartamento de prueba');
    expect(result[0].owner_name).toBe('Propietaria Uno');
    expect(result[0].broker_name).toBe('Carlos Corretor');
  });

  it('devuelve lista vacía sin consultas extra cuando no hay captaciones', async () => {
    mock.results.set('captures', { default: { data: [], error: null } });
    const result = await listCaptures(COMPANY_ID);
    expect(result).toEqual([]);
    expect(mock.mockFrom).toHaveBeenCalledTimes(1);
  });
});

describe('updateCaptureStatus', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('actualiza el estado de la captación', async () => {
    mock.results.set('captures', {
      single: { data: { id: 'cap-1', status: 'converted' }, error: null },
    });
    const result = await updateCaptureStatus(COMPANY_ID, 'cap-1', 'converted');
    expect(result.status).toBe('converted');
    const updates = callsTo(mock, 'captures', 'update');
    expect(updates[0].args[0]).toEqual({ status: 'converted' });
  });
});
