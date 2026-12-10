import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  PUBLIC_LISTING_COLUMNS,
  PUBLIC_MEDIA_COLUMNS,
  PUBLIC_PROPERTY_COLUMNS,
  applyPortalFilters,
  getPublicListing,
  listPublicListings,
  recordListingEvent,
  requestPortalVisit,
  submitPortalInquiry,
  whatsappLink,
  type PortalPropertyQueryBuilder,
} from '@/features/portal/services/publicPortal';
import type { Listing, PublicProperty } from '@/features/portal/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function baseListing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: 'listing-1',
    company_id: COMPANY_ID,
    property_id: 'prop-1',
    status: 'published',
    is_featured: false,
    priority: 0,
    public_title: 'Apartamento de prueba',
    public_description: 'Descripción pública de prueba.',
    seo_data: {},
    published_at: '2026-12-08T10:00:00Z',
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
    ...overrides,
  };
}

function basePublicProperty(overrides: Partial<PublicProperty> = {}): PublicProperty {
  return {
    id: 'prop-1',
    code: 'APT-0001',
    title: 'Apartamento de prueba',
    description: 'Descripción del inmueble.',
    type: 'apartment',
    purpose: 'sale_and_rent',
    status: 'available',
    condition: 'good',
    address_neighborhood: 'Centro',
    address_city: 'Campo Grande',
    address_state: 'MS',
    total_area_m2: 85,
    built_area_m2: 78,
    bedrooms: 2,
    suites: 1,
    bathrooms: 2,
    garages: 1,
    features: { mobiliado: true },
    sale_price: 450000,
    rent_price: 2800,
    condo_fee: 450,
    ...overrides,
  };
}

/** Constructor falso que solo registra las llamadas (para applyPortalFilters). */
function recordingBuilder() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder = {} as PortalPropertyQueryBuilder;
  for (const method of ['eq', 'ilike', 'in', 'or', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  return { builder, calls };
}

describe('lista blanca de columnas públicas', () => {
  it('la ficha pública NO incluye datos del propietario ni valores internos', () => {
    for (const forbidden of [
      'owner_id',
      'address_street',
      'address_number',
      'address_complement',
      'address_zip_code',
      'latitude',
      'longitude',
      'registration_number',
      'iptu_number',
      'iptu_value',
      'negotiation_terms',
      'seo_data',
    ]) {
      expect(PUBLIC_PROPERTY_COLUMNS).not.toContain(forbidden);
      expect(PUBLIC_LISTING_COLUMNS).not.toContain(forbidden);
    }
    expect(PUBLIC_PROPERTY_COLUMNS).toContain('address_neighborhood');
    expect(PUBLIC_PROPERTY_COLUMNS).toContain('sale_price');
    expect(PUBLIC_PROPERTY_COLUMNS).toContain('bedrooms');
  });

  it('las fotos públicas no exponen company_id', () => {
    expect(PUBLIC_MEDIA_COLUMNS).not.toContain('company_id');
    expect(PUBLIC_MEDIA_COLUMNS).toContain('storage_path');
  });
});

describe('applyPortalFilters', () => {
  it('aplica tipo, finalidad, barrio y ciudad', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, {
      type: 'apartment',
      purpose: 'rent',
      neighborhood: 'Centro',
      city: 'Campo Grande',
    });
    expect(calls).toContainEqual({ method: 'eq', args: ['type', 'apartment'] });
    expect(calls).toContainEqual({
      method: 'in',
      args: ['purpose', ['rent', 'sale_and_rent', 'administration']],
    });
    expect(calls).toContainEqual({
      method: 'ilike',
      args: ['address_neighborhood', '%Centro%'],
    });
    expect(calls).toContainEqual({ method: 'ilike', args: ['address_city', '%Campo Grande%'] });
  });

  it('aplica el rango de valor a venta y a alquiler a la vez', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { minValue: 100000, maxValue: 500000 });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['sale_price.gte.100000,rent_price.gte.100000'],
    });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['sale_price.lte.500000,rent_price.lte.500000'],
    });
  });

  it('aplica la búsqueda libre a título, barrio y ciudad', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { text: 'Centro' });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['title.ilike.%Centro%,address_neighborhood.ilike.%Centro%,address_city.ilike.%Centro%'],
    });
  });

  it('reconoce una palabra de tipo en la búsqueda libre', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { text: 'casa' });
    expect(calls).toContainEqual({
      method: 'or',
      args: [
        'title.ilike.%casa%,address_neighborhood.ilike.%casa%,address_city.ilike.%casa%,type.eq.house',
      ],
    });
  });

  it('ignora una búsqueda libre vacía', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { text: '   ' });
    expect(calls).toEqual([]);
  });
});

describe('listPublicListings', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.rpcCalls.length = 0;
    mock.results.clear();
    mock.rpcResults.clear();
  });

  it('un inmueble sin publicar NO aparece en la búsqueda pública', async () => {
    // Solo el anuncio publicado llega a la consulta de inmuebles: el
    // borrador (prop-2) nunca se incluye en el `in('id', ...)`.
    mock.results.set('listings', {
      default: {
        data: [
          baseListing({ id: 'listing-1', property_id: 'prop-1' }),
          baseListing({ id: 'listing-2', property_id: 'prop-2', status: 'draft' }),
        ],
        error: null,
      },
    });
    mock.results.set('properties', {
      default: { data: [basePublicProperty()], error: null },
    });
    mock.results.set('property_media', { default: { data: [], error: null } });

    const result = await listPublicListings();

    expect(callsTo(mock, 'listings', 'eq')).toContainEqual({
      table: 'listings',
      method: 'eq',
      args: ['status', 'published'],
    });
    const inCalls = callsTo(mock, 'properties', 'in');
    expect(inCalls).toHaveLength(1);
    expect(inCalls[0].args).toEqual(['id', ['prop-1', 'prop-2']]);
    // La unión en JS descarta el inmueble no disponible en la respuesta.
    expect(result).toHaveLength(1);
    expect(result[0].listing.id).toBe('listing-1');
  });

  it('los filtros devuelven solo anuncios publicados que los cumplen', async () => {
    mock.results.set('listings', {
      default: { data: [baseListing()], error: null },
    });
    mock.results.set('properties', {
      default: { data: [basePublicProperty()], error: null },
    });
    mock.results.set('property_media', { default: { data: [], error: null } });

    const result = await listPublicListings({
      type: 'apartment',
      purpose: 'rent',
      minValue: 2000,
      maxValue: 3000,
    });

    expect(callsTo(mock, 'properties', 'eq')).toContainEqual({
      table: 'properties',
      method: 'eq',
      args: ['status', 'available'],
    });
    expect(callsTo(mock, 'properties', 'eq')).toContainEqual({
      table: 'properties',
      method: 'eq',
      args: ['type', 'apartment'],
    });
    expect(callsTo(mock, 'properties', 'or')).toContainEqual({
      table: 'properties',
      method: 'or',
      args: ['sale_price.gte.2000,rent_price.gte.2000'],
    });
    expect(result).toHaveLength(1);
  });

  it('la búsqueda usa solo las columnas de la lista blanca', async () => {
    mock.results.set('listings', { default: { data: [], error: null } });
    await listPublicListings();
    expect(callsTo(mock, 'listings', 'select')).toContainEqual({
      table: 'listings',
      method: 'select',
      args: [PUBLIC_LISTING_COLUMNS],
    });
  });
});

describe('getPublicListing', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('un anuncio en borrador devuelve null (no expone nada)', async () => {
    mock.results.set('listings', {
      maybeSingle: { data: null, error: null },
    });
    const result = await getPublicListing('listing-2');
    expect(result).toBeNull();
    expect(callsTo(mock, 'listings', 'eq')).toContainEqual({
      table: 'listings',
      method: 'eq',
      args: ['status', 'published'],
    });
    // Sin anuncio publicado no se consulta ni el inmueble ni las fotos.
    expect(callsTo(mock, 'properties', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'property_media', 'select')).toHaveLength(0);
  });

  it('la ficha selecciona solo columnas públicas del inmueble', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });
    mock.results.set('properties', {
      maybeSingle: { data: basePublicProperty(), error: null },
    });
    mock.results.set('property_media', { default: { data: [], error: null } });
    const result = await getPublicListing('listing-1');
    expect(result?.property.id).toBe('prop-1');
    expect(callsTo(mock, 'properties', 'select')).toContainEqual({
      table: 'properties',
      method: 'select',
      args: [PUBLIC_PROPERTY_COLUMNS],
    });
    expect(callsTo(mock, 'property_media', 'select')).toContainEqual({
      table: 'property_media',
      method: 'select',
      args: [PUBLIC_MEDIA_COLUMNS],
    });
  });
});

describe('recordListingEvent', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.rpcCalls.length = 0;
    mock.rpcResults.clear();
  });

  it('registra la vista con la función de la base de datos', async () => {
    await recordListingEvent('listing-1', 'view');
    expect(mock.rpcCalls).toContainEqual({
      fn: 'record_listing_event',
      args: { p_listing_id: 'listing-1', p_event: 'view' },
    });
  });
});

describe('submitPortalInquiry', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.rpcCalls.length = 0;
    mock.results.clear();
    mock.rpcResults.clear();
  });

  it('crea un lead en el CRM con origin portal + interacción + consulta', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });

    const result = await submitPortalInquiry('listing-1', {
      visitorName: 'Interesada de Prueba',
      visitorEmail: 'interesada@prueba.invalid',
      visitorPhone: '+55 67 99999-0013',
      message: 'Me interesa el apartamento.',
    });

    // Los ids se generan en el cliente (crypto.randomUUID): `anon` no
    // tiene SELECT sobre contacts/listing_inquiries y un `.select('id')`
    // tras el insert fallaría en Supabase real.
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(result.contactId).toMatch(uuidPattern);
    expect(result.inquiryId).toMatch(uuidPattern);

    const contactInserts = callsTo(mock, 'contacts', 'insert');
    expect(contactInserts).toHaveLength(1);
    const contactRow = contactInserts[0].args[0] as Record<string, unknown>;
    expect(contactRow.id).toBe(result.contactId);
    expect(contactRow.origin).toBe('portal');
    expect(contactRow.status).toBe('prospect');
    expect(contactRow.type).toBe('person');
    expect(contactRow.full_name).toBe('Interesada de Prueba');

    const interactionInserts = callsTo(mock, 'contact_interactions', 'insert');
    expect(interactionInserts).toHaveLength(1);
    const interactionRow = interactionInserts[0].args[0] as Record<string, unknown>;
    expect(interactionRow.channel).toBe('portal');
    expect(interactionRow.contact_id).toBe(result.contactId);

    const inquiryInserts = callsTo(mock, 'listing_inquiries', 'insert');
    expect(inquiryInserts).toHaveLength(1);
    const inquiryRow = inquiryInserts[0].args[0] as Record<string, unknown>;
    expect(inquiryRow.id).toBe(result.inquiryId);
    expect(inquiryRow.contact_id).toBe(result.contactId);
    expect(inquiryRow.listing_id).toBe('listing-1');
    expect(inquiryRow.status).toBe('new');

    expect(mock.rpcCalls).toContainEqual({
      fn: 'record_listing_event',
      args: { p_listing_id: 'listing-1', p_event: 'inquiry' },
    });
  });

  it('falla si el anuncio no está publicado (no crea lead)', async () => {
    mock.results.set('listings', { maybeSingle: { data: null, error: null } });
    await expect(
      submitPortalInquiry('listing-2', {
        visitorName: 'Interesada de Prueba',
        visitorEmail: 'interesada@prueba.invalid',
      }),
    ).rejects.toThrow('ya no está publicado');
    expect(callsTo(mock, 'contacts', 'insert')).toHaveLength(0);
  });
});

describe('requestPortalVisit', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.rpcCalls.length = 0;
    mock.results.clear();
    mock.rpcResults.clear();
  });

  it('crea la visita con estado scheduled y el corredor del portal', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });
    mock.rpcResults.set('portal_visit_broker', { data: 'broker-1', error: null });

    const result = await requestPortalVisit('listing-1', {
      visitorName: 'Interesada de Prueba',
      visitorEmail: 'interesada@prueba.invalid',
      visitorPhone: '',
      date: '2026-12-20',
      time: '10:00',
      message: '',
    });

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(result.visitId).toMatch(uuidPattern);
    const visitInserts = callsTo(mock, 'visits', 'insert');
    expect(visitInserts).toHaveLength(1);
    const visitRow = visitInserts[0].args[0] as Record<string, unknown>;
    expect(visitRow.id).toBe(result.visitId);
    expect(visitRow.status).toBe('scheduled');
    expect(visitRow.broker_id).toBe('broker-1');
    expect(visitRow.client_id).toBe(result.contactId);
    expect(visitRow.property_id).toBe('prop-1');
    expect(visitRow.scheduled_at).toBe(new Date('2026-12-20T10:00:00').toISOString());
  });

  it('sin corredor asignable guarda la solicitud pero no crea la visita', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });
    mock.rpcResults.set('portal_visit_broker', { data: null, error: null });

    const result = await requestPortalVisit('listing-1', {
      visitorName: 'Interesada de Prueba',
      visitorEmail: 'interesada@prueba.invalid',
      visitorPhone: '',
      date: '2026-12-20',
      time: '10:00',
    });

    expect(result.visitId).toBeNull();
    const inquiryInserts = callsTo(mock, 'listing_inquiries', 'insert');
    expect(inquiryInserts).toHaveLength(1);
    expect(result.inquiryId).toBe(
      (inquiryInserts[0].args[0] as Record<string, unknown>).id,
    );
    expect(callsTo(mock, 'visits', 'insert')).toHaveLength(0);
  });
});

describe('whatsappLink', () => {
  it('construye un enlace wa.me solo con dígitos y el mensaje codificado', () => {
    expect(whatsappLink('+55 67 99999-0000', 'Hola, me interesa.')).toBe(
      'https://wa.me/5567999990000?text=Hola%2C%20me%20interesa.',
    );
  });

  it('asume Brasil (+55) si el teléfono no trae código de país', () => {
    expect(whatsappLink('(67) 99999-0000', 'Hola')).toBe(
      'https://wa.me/5567999990000?text=Hola',
    );
  });

  it('devuelve null sin teléfono (no hay botón de WhatsApp)', () => {
    expect(whatsappLink(null, 'Hola')).toBeNull();
    expect(whatsappLink('', 'Hola')).toBeNull();
  });
});
