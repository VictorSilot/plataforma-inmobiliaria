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
    public_title: 'Apartamento de teste',
    public_description: 'Descrição pública de teste.',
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
    title: 'Apartamento de teste',
    description: 'Descrição do imóvel.',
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

/** Construtor falso que apenas registra as chamadas (para applyPortalFilters). */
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

describe('lista branca de colunas públicas', () => {
  it('a ficha pública NÃO inclui dados do proprietário nem valores internos', () => {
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

  it('as fotos públicas não expõem company_id', () => {
    expect(PUBLIC_MEDIA_COLUMNS).not.toContain('company_id');
    expect(PUBLIC_MEDIA_COLUMNS).toContain('storage_path');
  });
});

describe('applyPortalFilters', () => {
  it('aplica tipo, finalidade, bairro e cidade', () => {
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

  it('aplica a faixa de valor a venda e aluguel ao mesmo tempo', () => {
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

  it('aplica a busca livre a título, bairro e cidade', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { text: 'Centro' });
    expect(calls).toContainEqual({
      method: 'or',
      args: ['title.ilike.%Centro%,address_neighborhood.ilike.%Centro%,address_city.ilike.%Centro%'],
    });
  });

  it('reconhece uma palavra de tipo na busca livre', () => {
    const { builder, calls } = recordingBuilder();
    applyPortalFilters(builder, { text: 'casa' });
    expect(calls).toContainEqual({
      method: 'or',
      args: [
        'title.ilike.%casa%,address_neighborhood.ilike.%casa%,address_city.ilike.%casa%,type.eq.house',
      ],
    });
  });

  it('ignora uma busca livre vazia', () => {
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

  it('um imóvel não publicado NÃO aparece na busca pública', async () => {
    // Só o anúncio publicado chega à consulta de imóveis: o
    // rascunho (prop-2) nunca é incluído no `in('id', ...)`.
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
    // A junção em JS descarta o imóvel indisponível na resposta.
    expect(result).toHaveLength(1);
    expect(result[0].listing.id).toBe('listing-1');
  });

  it('os filtros retornam apenas anúncios publicados que os atendem', async () => {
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

  it('a busca usa apenas as colunas da lista branca', async () => {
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

  it('um anúncio em rascunho retorna null (não expõe nada)', async () => {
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
    // Sem anúncio publicado, não se consulta nem o imóvel nem as fotos.
    expect(callsTo(mock, 'properties', 'select')).toHaveLength(0);
    expect(callsTo(mock, 'property_media', 'select')).toHaveLength(0);
  });

  it('a ficha seleciona apenas colunas públicas do imóvel', async () => {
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

  it('registra a visualização com a função do banco de dados', async () => {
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

  it('cria um lead no CRM com origin portal + interação + consulta', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });

    const result = await submitPortalInquiry('listing-1', {
      visitorName: 'Interessada de Teste',
      visitorEmail: 'interessada@teste.invalid',
      visitorPhone: '+55 67 99999-0013',
      message: 'Tenho interesse no apartamento.',
    });

    // Os ids são gerados no cliente (crypto.randomUUID): `anon` não
    // tem SELECT sobre contacts/listing_inquiries e um `.select('id')`
    // após o insert falharia no Supabase real.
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
    expect(contactRow.full_name).toBe('Interessada de Teste');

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

  it('falha se o anúncio não estiver publicado (não cria lead)', async () => {
    mock.results.set('listings', { maybeSingle: { data: null, error: null } });
    await expect(
      submitPortalInquiry('listing-2', {
        visitorName: 'Interessada de Teste',
        visitorEmail: 'interessada@teste.invalid',
      }),
    ).rejects.toThrow('não está mais publicado');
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

  it('cria a visita com status scheduled e o corretor do portal', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });
    mock.rpcResults.set('portal_visit_broker', { data: 'broker-1', error: null });

    const result = await requestPortalVisit('listing-1', {
      visitorName: 'Interessada de Teste',
      visitorEmail: 'interessada@teste.invalid',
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

  it('sem corretor atribuível, salva a solicitação, mas não cria a visita', async () => {
    mock.results.set('listings', { maybeSingle: { data: baseListing(), error: null } });
    mock.rpcResults.set('portal_visit_broker', { data: null, error: null });

    const result = await requestPortalVisit('listing-1', {
      visitorName: 'Interessada de Teste',
      visitorEmail: 'interessada@teste.invalid',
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
  it('constrói um link wa.me apenas com dígitos e a mensagem codificada', () => {
    expect(whatsappLink('+55 67 99999-0000', 'Olá, tenho interesse.')).toBe(
      'https://wa.me/5567999990000?text=Ol%C3%A1%2C%20tenho%20interesse.',
    );
  });

  it('assume Brasil (+55) se o telefone não trouxer código do país', () => {
    expect(whatsappLink('(67) 99999-0000', 'Olá')).toBe(
      'https://wa.me/5567999990000?text=Ol%C3%A1',
    );
  });

  it('retorna null sem telefone (não há botão de WhatsApp)', () => {
    expect(whatsappLink(null, 'Olá')).toBeNull();
    expect(whatsappLink('', 'Olá')).toBeNull();
  });
});
