import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Listing, ListingStats, ListingStatus } from '../types';

/**
 * Servicio de administración del portal (Etapa 13): control de
 * publicación y estadísticas. Solo lo usa el equipo con sesión
 * (políticas `*_tenant_isolation` de la migración 013).
 *
 * Publicar exige que el inmueble esté disponible: un inmueble
 * alquilado, vendido o en captación no se publica desde aquí (la
 * ficha pública, además, filtra por properties.status = 'available',
 * así que un anuncio publicado de un inmueble no disponible no se ve
 * igualmente). Despublicar pasa el anuncio a borrador y lo retira del
 * portal de inmediato.
 *
 * Las estadísticas NO son un juicio de calidad: los clics solos no
 * indican nada (ver PublishControlPage, que los muestra siempre junto
 * a visitas y consultas recibidas).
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

/** Todos los anuncios de la empresa con los datos del inmueble. */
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

/** Inmuebles de la empresa que se pueden publicar (con su anuncio, si lo tienen). */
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

/** Un anuncio de la empresa, o null si no existe. */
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

/** Estadísticas de un anuncio (ceros si aún no tiene fila). */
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

/** Estadísticas de todos los anuncios de la empresa, por listing_id. */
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
 * Publica un inmueble: crea el anuncio (o republica el existente) con
 * status 'published' y published_at = ahora. Exige inmueble disponible.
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
  if (!propertyRow) throw new Error('Inmueble no encontrado.');
  if ((propertyRow as { status: string }).status !== 'available') {
    throw new Error('Solo se puede publicar un inmueble disponible.');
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
 * Despublica un anuncio: pasa a borrador y limpia published_at. El
 * anuncio deja de aparecer en el portal de inmediato (la búsqueda
 * pública solo devuelve status = 'published').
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

/** Actualiza título, descripción, destacado, prioridad o estado de un anuncio. */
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
    if (!current) throw new Error('Anuncio no encontrado.');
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
