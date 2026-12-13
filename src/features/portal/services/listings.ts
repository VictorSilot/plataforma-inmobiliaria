import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Listing, ListingStats, ListingStatus } from '../types';

/**
 * Serviço de administração do portal (Etapa 13): controle de
 * publicação e estatísticas. Só a equipe com sessão o usa
 * (políticas `*_tenant_isolation` da migração 013).
 *
 * Publicar exige que o imóvel esteja disponível: um imóvel
 * alugado, vendido ou em captação não é publicado por aqui (a
 * ficha pública, além disso, filtra por properties.status = 'available',
 * então um anúncio publicado de um imóvel indisponível também não aparece
 * ). Despublicar passa o anúncio para rascunho e o retira do
 * portal imediatamente.
 *
 * As estatísticas NÃO são um juízo de qualidade: os cliques, sozinhos, não
 * indicam nada (ver PublishControlPage, que os mostra sempre junto
 * a visitas e consultas recebidas).
 */

export interface ListingWithProperty extends Listing {
  property_code: string | null;
  property_title: string | null;
  property_type: string | null;
  property_purpose: string | null;
  property_status: string | null;
}

export interface PublishableProperty {
  id: string;
  code: string;
  title: string;
  type: string;
  purpose: string;
  status: string;
}

interface PropertyRow {
  id: string;
  code: string;
  title: string;
  type: string;
  purpose: string;
  status: string;
}

async function listPropertiesByIds(
  companyId: string,
  propertyIds: string[],
): Promise<Map<string, PropertyRow>> {
  const supabase = requireSupabase();
  if (propertyIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('properties')
    .select('id, code, title, type, purpose, status')
    .eq('company_id', companyId)
    .in('id', propertyIds);
  if (error) throw new Error(errorMessage(error));
  return new Map(((data ?? []) as PropertyRow[]).map((p) => [p.id, p]));
}

/** Todos os anúncios da empresa com os dados do imóvel. */
export async function listListings(companyId: string): Promise<ListingWithProperty[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listings')
    .select('*')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const listings = (data ?? []) as Listing[];
  const properties = await listPropertiesByIds(
    companyId,
    listings.map((l) => l.property_id),
  );
  return listings.map((listing) => {
    const property = properties.get(listing.property_id);
    return {
      ...listing,
      property_code: property?.code ?? null,
      property_title: property?.title ?? null,
      property_type: property?.type ?? null,
      property_purpose: property?.purpose ?? null,
      property_status: property?.status ?? null,
    };
  });
}

/** Imóveis da empresa que podem ser publicados (com seu anúncio, se tiverem). */
export async function listPublishableProperties(
  companyId: string,
): Promise<Array<PublishableProperty & { listing: Listing | null }>> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select('id, code, title, type, purpose, status')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const properties = (data ?? []) as PropertyRow[];

  const { data: listingRows, error: listingsError } = await supabase
    .from('listings')
    .select('*')
    .eq('company_id', companyId);
  if (listingsError) throw new Error(errorMessage(listingsError));
  const listingByPropertyId = new Map(
    ((listingRows ?? []) as Listing[]).map((l) => [l.property_id, l]),
  );
  return properties.map((p) => ({ ...p, listing: listingByPropertyId.get(p.id) ?? null }));
}

/** Um anúncio da empresa, ou null se não existir. */
export async function getListing(companyId: string, listingId: string): Promise<Listing | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listings')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', listingId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as Listing | null;
}

/** Estatísticas de um anúncio (zeros se ainda não tiver linha). */
export async function getListingStats(companyId: string, listingId: string): Promise<ListingStats> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listing_stats')
    .select('*')
    .eq('company_id', companyId)
    .eq('listing_id', listingId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (data) return data as ListingStats;
  return {
    id: '',
    company_id: companyId,
    listing_id: listingId,
    views_count: 0,
    contacts_count: 0,
    favorites_count: 0,
    clicks_count: 0,
    last_viewed_at: null,
    created_at: '',
    updated_at: '',
  };
}

/** Estatísticas de todos os anúncios da empresa, por listing_id. */
export async function listListingStats(companyId: string): Promise<Map<string, ListingStats>> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listing_stats')
    .select('*')
    .eq('company_id', companyId);
  if (error) throw new Error(errorMessage(error));
  return new Map(((data ?? []) as ListingStats[]).map((s) => [s.listing_id, s]));
}

export interface PublishListingInput {
  publicTitle?: string | null;
  publicDescription?: string | null;
  isFeatured?: boolean;
  priority?: number;
}

/**
 * Publica um imóvel: cria o anúncio (ou republica o existente) com
 * status 'published' e published_at = agora. Exige imóvel disponível.
 */
export async function publishListing(
  companyId: string,
  propertyId: string,
  input: PublishListingInput = {},
): Promise<Listing> {
  const supabase = requireSupabase();
  const { data: propertyRow, error: propertyError } = await supabase
    .from('properties')
    .select('id, status')
    .eq('company_id', companyId)
    .eq('id', propertyId)
    .maybeSingle();
  if (propertyError) throw new Error(errorMessage(propertyError));
  if (!propertyRow) throw new Error('Imóvel não encontrado.');
  if ((propertyRow as { status: string }).status !== 'available') {
    throw new Error('Só é possível publicar um imóvel disponível.');
  }

  const { data: existing, error: existingError } = await supabase
    .from('listings')
    .select('*')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .maybeSingle();
  if (existingError) throw new Error(errorMessage(existingError));

  const patch = {
    status: 'published' as ListingStatus,
    published_at: new Date().toISOString(),
    ...(input.publicTitle !== undefined ? { public_title: input.publicTitle } : {}),
    ...(input.publicDescription !== undefined
      ? { public_description: input.publicDescription }
      : {}),
    ...(input.isFeatured !== undefined ? { is_featured: input.isFeatured } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
  };

  if (existing) {
    const { data, error } = await supabase
      .from('listings')
      .update(patch)
      .eq('company_id', companyId)
      .eq('id', (existing as Listing).id)
      .select()
      .single();
    if (error) throw new Error(errorMessage(error));
    return data as Listing;
  }

  const { data, error } = await supabase
    .from('listings')
    .insert({
      company_id: companyId,
      property_id: propertyId,
      ...patch,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Listing;
}

/**
 * Despublica um anúncio: passa para rascunho e limpa published_at. O
 * anúncio deixa de aparecer no portal imediatamente (a busca
 * pública só retorna status = 'published').
 */
export async function unpublishListing(companyId: string, listingId: string): Promise<Listing> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listings')
    .update({ status: 'draft' as ListingStatus, published_at: null })
    .eq('company_id', companyId)
    .eq('id', listingId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Listing;
}

export interface UpdateListingInput {
  status?: ListingStatus;
  isFeatured?: boolean;
  priority?: number;
  publicTitle?: string | null;
  publicDescription?: string | null;
}

/** Atualiza título, descrição, destaque, prioridade ou status de um anúncio. */
export async function updateListing(
  companyId: string,
  listingId: string,
  input: UpdateListingInput,
): Promise<Listing> {
  const supabase = requireSupabase();
  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) patch.status = input.status;
  if (input.isFeatured !== undefined) patch.is_featured = input.isFeatured;
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.publicTitle !== undefined) patch.public_title = input.publicTitle?.trim() || null;
  if (input.publicDescription !== undefined)
    patch.public_description = input.publicDescription?.trim() || null;
  if (patch.status === 'published') patch.published_at = new Date().toISOString();
  if (patch.status !== undefined && patch.status !== 'published') patch.published_at = null;
  if (Object.keys(patch).length === 0) {
    const current = await getListing(companyId, listingId);
    if (!current) throw new Error('Anúncio não encontrado.');
    return current;
  }
  const { data, error } = await supabase
    .from('listings')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', listingId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Listing;
}
