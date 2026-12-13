import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  getListingStats,
  listListings,
  publishListing,
  unpublishListing,
  updateListing,
} from '@/features/portal/services/listings';
import type { Listing } from '@/features/portal/types';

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
    status: 'draft',
    is_featured: false,
    priority: 0,
    public_title: 'Apartamento de teste',
    public_description: null,
    seo_data: {},
    published_at: null,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
    ...overrides,
  };
}

describe('publishListing', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('publica um imóvel disponível com published_at', async () => {
    mock.results.set('properties', {
      maybeSingle: { data: { id: 'prop-1', status: 'available' }, error: null },
    });
    mock.results.set('listings', {
      maybeSingle: { data: null, error: null },
      single: { data: baseListing({ status: 'published' }), error: null },
    });

    const result = await publishListing(COMPANY_ID, 'prop-1');
    expect(result.status).toBe('published');
    const inserts = callsTo(mock, 'listings', 'insert');
    expect(inserts).toHaveLength(1);
    const row = inserts[0].args[0] as Record<string, unknown>;
    expect(row.status).toBe('published');
    expect(row.property_id).toBe('prop-1');
    expect(typeof row.published_at).toBe('string');
  });

  it('recusa publicar um imóvel indisponível', async () => {
    mock.results.set('properties', {
      maybeSingle: { data: { id: 'prop-2', status: 'rented' }, error: null },
    });
    await expect(publishListing(COMPANY_ID, 'prop-2')).rejects.toThrow(
      'Só é possível publicar um imóvel disponível.',
    );
    expect(callsTo(mock, 'listings', 'insert')).toHaveLength(0);
    expect(callsTo(mock, 'listings', 'update')).toHaveLength(0);
  });

  it('republica o anúncio existente em vez de duplicá-lo', async () => {
    mock.results.set('properties', {
      maybeSingle: { data: { id: 'prop-1', status: 'available' }, error: null },
    });
    mock.results.set('listings', {
      maybeSingle: { data: baseListing(), error: null },
      single: { data: baseListing({ status: 'published' }), error: null },
    });
    await publishListing(COMPANY_ID, 'prop-1');
    expect(callsTo(mock, 'listings', 'insert')).toHaveLength(0);
    const updates = callsTo(mock, 'listings', 'update');
    expect(updates).toHaveLength(1);
    expect((updates[0].args[0] as Record<string, unknown>).status).toBe('published');
  });
});

describe('unpublishListing', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('despublica imediatamente: rascunho e sem data de publicação', async () => {
    mock.results.set('listings', {
      single: { data: baseListing({ status: 'draft', published_at: null }), error: null },
    });
    const result = await unpublishListing(COMPANY_ID, 'listing-1');
    expect(result.status).toBe('draft');
    const updates = callsTo(mock, 'listings', 'update');
    expect(updates).toHaveLength(1);
    const patch = updates[0].args[0] as Record<string, unknown>;
    expect(patch.status).toBe('draft');
    expect(patch.published_at).toBeNull();
  });
});

describe('updateListing', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('marca o anúncio como destaque', async () => {
    mock.results.set('listings', {
      single: { data: baseListing({ is_featured: true }), error: null },
    });
    await updateListing(COMPANY_ID, 'listing-1', { isFeatured: true });
    const updates = callsTo(mock, 'listings', 'update');
    expect((updates[0].args[0] as Record<string, unknown>).is_featured).toBe(true);
  });
});

describe('listListings', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('junta cada anúncio aos dados de seu imóvel', async () => {
    mock.results.set('listings', {
      default: { data: [baseListing({ status: 'published' })], error: null },
    });
    mock.results.set('properties', {
      default: {
        data: [
          { id: 'prop-1', code: 'APT-0001', title: 'Apartamento', type: 'apartment', purpose: 'sale', status: 'available' },
        ],
        error: null,
      },
    });
    const result = await listListings(COMPANY_ID);
    expect(result).toHaveLength(1);
    expect(result[0].property_code).toBe('APT-0001');
    expect(result[0].property_status).toBe('available');
  });
});

describe('getListingStats', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('retorna zeros quando o anúncio ainda não tem estatísticas', async () => {
    mock.results.set('listing_stats', { maybeSingle: { data: null, error: null } });
    const stats = await getListingStats(COMPANY_ID, 'listing-1');
    expect(stats.views_count).toBe(0);
    expect(stats.contacts_count).toBe(0);
    expect(stats.clicks_count).toBe(0);
  });

  it('retorna a linha quando ela existe', async () => {
    mock.results.set('listing_stats', {
      maybeSingle: {
        data: {
          id: 'stats-1',
          company_id: COMPANY_ID,
          listing_id: 'listing-1',
          views_count: 12,
          contacts_count: 2,
          favorites_count: 1,
          clicks_count: 5,
          last_viewed_at: '2026-12-08T12:00:00Z',
        },
        error: null,
      },
    });
    const stats = await getListingStats(COMPANY_ID, 'listing-1');
    expect(stats.views_count).toBe(12);
    expect(stats.contacts_count).toBe(2);
    expect(stats.clicks_count).toBe(5);
  });
});
