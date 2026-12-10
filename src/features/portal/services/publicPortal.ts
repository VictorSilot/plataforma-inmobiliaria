import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  PENDING_PHOTO_PREFIX,
  PROPERTY_PHOTOS_BUCKET,
} from '@/features/inmuebles/services/photos';
import type {
  CompanyPublicContact,
  Listing,
  PortalFilters,
  PublicListingCard,
  PublicListingDetail,
  PublicProperty,
  PublicPropertyPhoto,
} from '../types';
import { combineDateTime, type PortalInquiryFormValues, type PortalVisitFormValues } from './schemas';
import type { PropertyType } from '@/features/inmuebles/types';

/**
 * Servicio público del portal (Etapa 13).
 *
 * Lo consume un visitante SIN sesión, con la clave anónima (rol `anon`).
 * La seguridad pública tiene dos capas (ver db/migrations/013_portal.sql):
 *
 *   1. FILAS (RLS en la migración): `anon` solo lee anuncios con
 *      status = 'published' y los inmuebles/fotos de esos anuncios.
 *   2. COLUMNAS (aquí): este servicio selecciona SOLO las columnas de
 *      las listas blancas PUBLIC_*_COLUMNS. NUNCA se hace `select('*')`
 *      desde el portal, y ningún servicio público lee `companies`,
 *      `contacts`, `captures` ni `visits` directamente.
 *
 * LISTA BLANCA DE COLUMNAS PÚBLICAS — lo que un visitante puede ver:
 *   listings:  id, company_id, property_id, status, is_featured,
 *              priority, public_title, public_description, published_at,
 *              created_at, updated_at. NUNCA seo_data.
 *   properties: id, code, title, description, type, purpose, status,
 *              condition, address_neighborhood, address_city,
 *              address_state, total_area_m2, built_area_m2, bedrooms,
 *              suites, bathrooms, garages, features, sale_price,
 *              rent_price, condo_fee.
 *              NUNCA: owner_id, dirección exacta (calle, número,
 *              complemento, CEP), coordenadas, matrícula/IPTU,
 *              negotiation_terms ni ningún valor interno.
 *   property_media: id, property_id, media_type, storage_path,
 *              file_name, sort_order, is_cover, caption.
 *              NUNCA company_id (no lo necesita el visitante).
 *
 * Un anuncio publicado solo aparece si su inmueble sigue disponible:
 * la búsqueda filtra listings.status = 'published' Y
 * properties.status = 'available'. Despublicar (pasar el anuncio a
 * borrador) lo retira del portal de inmediato, porque la consulta ya
 * no lo devuelve; la política RLS `listings_public_read` lo refuerza.
 */

// ---------------------------------------------------------------------------
// Listas blancas de columnas públicas (ver encabezado del archivo)
// ---------------------------------------------------------------------------

export const PUBLIC_LISTING_COLUMNS =
  'id, company_id, property_id, status, is_featured, priority, public_title, public_description, published_at, created_at, updated_at';

export const PUBLIC_PROPERTY_COLUMNS =
  'id, code, title, description, type, purpose, status, condition, address_neighborhood, address_city, address_state, total_area_m2, built_area_m2, bedrooms, suites, bathrooms, garages, features, sale_price, rent_price, condo_fee';

export const PUBLIC_MEDIA_COLUMNS =
  'id, property_id, media_type, storage_path, file_name, sort_order, is_cover, caption';

/** Tipo mínimo del constructor de consultas de Supabase que usa este módulo. */
export interface PortalPropertyQueryBuilder {
  eq: (column: string, value: unknown) => PortalPropertyQueryBuilder;
  ilike: (column: string, value: string) => PortalPropertyQueryBuilder;
  in: (column: string, values: unknown[]) => PortalPropertyQueryBuilder;
  or: (filters: string) => PortalPropertyQueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => PortalPropertyQueryBuilder;
}

/**
 * Palabras en portugués que la búsqueda libre reconoce como tipo de
 * inmueble (Etapa 17): la página principal busca por «cidade, bairro ou
 * tipo», así que «casa» también filtra por el tipo casa.
 */
const TYPE_WORDS: Record<string, PropertyType> = {
  casa: 'house',
  apartamento: 'apartment',
  terreno: 'land',
  comercial: 'commercial',
  studio: 'studio',
  'estúdio': 'studio',
  estudio: 'studio',
  'casa adosada': 'townhouse',
  rural: 'rural',
};

/**
 * Aplica los filtros de la búsqueda pública a una consulta de
 * `properties`. El rango de valor se aplica a venta y a alquiler a la
 * vez: basta con que uno de los dos esté en rango. La finalidad
 * ('sale' | 'rent') acepta los inmuebles de venta y alquiler
 * (purpose = 'sale_and_rent' sirve para ambas). Función pura y
 * testeable.
 */
export function applyPortalFilters(
  query: PortalPropertyQueryBuilder,
  filters: PortalFilters,
): PortalPropertyQueryBuilder {
  let q = query;
  if (filters.type) q = q.eq('type', filters.type);
  if (filters.purpose === 'sale') q = q.in('purpose', ['sale', 'sale_and_rent']);
  if (filters.purpose === 'rent') q = q.in('purpose', ['rent', 'sale_and_rent', 'administration']);
  if (filters.neighborhood) q = q.ilike('address_neighborhood', `%${filters.neighborhood}%`);
  if (filters.city) q = q.ilike('address_city', `%${filters.city}%`);
  if (filters.text) {
    // La búsqueda libre coincide con barrio, ciudad o título, y con el
    // tipo si el texto es una palabra de tipo conocida. Los caracteres
    // que romperían la sintaxis del filtro OR de PostgREST se quitan.
    const text = filters.text.replace(/[,()%]/g, ' ').trim();
    if (text) {
      const orParts = [
        `title.ilike.%${text}%`,
        `address_neighborhood.ilike.%${text}%`,
        `address_city.ilike.%${text}%`,
      ];
      const type = TYPE_WORDS[text.toLowerCase()];
      if (type) orParts.push(`type.eq.${type}`);
      q = q.or(orParts.join(','));
    }
  }
  if (filters.minValue !== undefined) {
    q = q.or(`sale_price.gte.${filters.minValue},rent_price.gte.${filters.minValue}`);
  }
  if (filters.maxValue !== undefined) {
    q = q.or(`sale_price.lte.${filters.maxValue},rent_price.lte.${filters.maxValue}`);
  }
  return q;
}

// ---------------------------------------------------------------------------
// Lectura pública
// ---------------------------------------------------------------------------

/** Un anuncio publicado por id, o null si no existe o no está publicado. */
export async function getPublishedListing(listingId: string): Promise<Listing | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('listings')
    .select(PUBLIC_LISTING_COLUMNS)
    .eq('id', listingId)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as Listing | null;
}

/**
 * Búsqueda pública: solo anuncios publicados de inmuebles disponibles.
 * Los filtros se aplican en la base sobre `properties`; la unión con
 * `listings` se hace en JavaScript (como enrichVisits en la Etapa 5)
 * para no depender del nombre generado de la clave foránea. El orden
 * es el del anuncio: destacados primero, luego por prioridad.
 */
export async function listPublicListings(
  filters: PortalFilters = {},
): Promise<PublicListingCard[]> {
  const supabase = requireSupabase();

  const { data: listingRows, error: listingsError } = await supabase
    .from('listings')
    .select(PUBLIC_LISTING_COLUMNS)
    .eq('status', 'published')
    .order('is_featured', { ascending: false })
    .order('priority', { ascending: false })
    .order('published_at', { ascending: false });
  if (listingsError) throw new Error(errorMessage(listingsError));
  const listings = (listingRows ?? []) as Listing[];
  if (listings.length === 0) return [];

  const propertyIds = [...new Set(listings.map((l) => l.property_id))];
  const propertyQuery = applyPortalFilters(
    supabase
      .from('properties')
      .select(PUBLIC_PROPERTY_COLUMNS)
      .eq('status', 'available')
      .in('id', propertyIds) as unknown as PortalPropertyQueryBuilder,
    filters,
  );
  const { data: propertyRows, error: propertiesError } = await (
    propertyQuery as unknown as Promise<{ data: PublicProperty[] | null; error: unknown }>
  );
  if (propertiesError) throw new Error(errorMessage(propertiesError));
  const properties = (propertyRows ?? []) as PublicProperty[];
  const propertyById = new Map(properties.map((p) => [p.id, p]));

  const { data: mediaRows, error: mediaError } = await supabase
    .from('property_media')
    .select(PUBLIC_MEDIA_COLUMNS)
    .in('property_id', propertyIds)
    .eq('is_cover', true);
  if (mediaError) throw new Error(errorMessage(mediaError));
  const coverByPropertyId = new Map(
    ((mediaRows ?? []) as PublicPropertyPhoto[]).map((m) => [m.property_id, m.storage_path]),
  );

  // Solo sobreviven los anuncios cuyo inmueble sigue disponible y pasa
  // los filtros: despublicar o alquilar/vender retira el anuncio aquí.
  return listings
    .filter((listing) => propertyById.has(listing.property_id))
    .map((listing) => ({
      listing,
      property: propertyById.get(listing.property_id) as PublicProperty,
      coverPhotoPath: coverByPropertyId.get(listing.property_id) ?? null,
    }));
}

/** Ficha pública completa de un anuncio, o null si no está publicado. */
export async function getPublicListing(listingId: string): Promise<PublicListingDetail | null> {
  const supabase = requireSupabase();
  const listing = await getPublishedListing(listingId);
  if (!listing) return null;

  const { data: propertyRow, error: propertyError } = await supabase
    .from('properties')
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq('id', listing.property_id)
    .eq('status', 'available')
    .maybeSingle();
  if (propertyError) throw new Error(errorMessage(propertyError));
  if (!propertyRow) return null;

  const { data: mediaRows, error: mediaError } = await supabase
    .from('property_media')
    .select(PUBLIC_MEDIA_COLUMNS)
    .eq('property_id', listing.property_id)
    .order('sort_order', { ascending: true });
  if (mediaError) throw new Error(errorMessage(mediaError));

  return {
    listing,
    property: propertyRow as PublicProperty,
    photos: (mediaRows ?? []) as PublicPropertyPhoto[],
  };
}

/** Datos públicos de contacto de la empresa (nombre y teléfono). */
export async function getCompanyPublicContact(
  companyId: string,
): Promise<CompanyPublicContact | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('company_public_contact', {
    p_company_id: companyId,
  });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as CompanyPublicContact[];
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Estadísticas (eventos del portal)
// ---------------------------------------------------------------------------

export type ListingEvent = 'view' | 'click' | 'inquiry';

/** Registra un evento del portal en listing_stats (vía record_listing_event). */
export async function recordListingEvent(listingId: string, event: ListingEvent): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('record_listing_event', {
    p_listing_id: listingId,
    p_event: event,
  });
  if (error) throw new Error(errorMessage(error));
}

/**
 * Registra una vista sin romper la página si falla: las estadísticas
 * son "best effort" y nunca deben impedir que el visitante vea el
 * inmueble.
 */
export async function recordListingViewBestEffort(listingId: string): Promise<void> {
  try {
    await recordListingEvent(listingId, 'view');
  } catch {
    // Intencionado: la vista no se pudo registrar; la ficha ya se mostró.
  }
}

// ---------------------------------------------------------------------------
// Fotos públicas
// ---------------------------------------------------------------------------

/**
 * URL firmada de corta duración para ver una foto del portal (null si
 * no hay archivo todavía: rutas `pendiente/...`). El bucket
 * `property-photos` debe permitir la creación de URLs firmadas con la
 * clave anónima para las fotos de anuncios publicados; si no, la
 * galería muestra el marcador de "foto pendiente" (ver STAGE_LOG).
 */
export async function getPublicPhotoUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath || storagePath.startsWith(PENDING_PHOTO_PREFIX)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(PROPERTY_PHOTOS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// WhatsApp (solo enlace wa.me — el envío es de la Etapa 14)
// ---------------------------------------------------------------------------

/**
 * Enlace wa.me con el teléfono público de la empresa y un mensaje
 * prellenado. Solo construye el enlace: no envía nada (el envío por
 * WhatsApp Business API es de la Etapa 14). Devuelve null sin teléfono.
 */
export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 0) return null;
  // Teléfonos brasileños sin código de país: se asume Brasil (+55).
  const international = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Formulario de contacto / solicitud de visita (crean el lead en el CRM)
// ---------------------------------------------------------------------------

export interface PortalLeadResult {
  contactId: string;
  inquiryId: string;
}

/**
 * Crea el lead en el CRM a partir de una consulta del portal: un
 * contacto con origin = 'portal' (sin papeles todavía: los asigna el
 * equipo al atenderlo) + una interacción en su historial (canal
 * 'portal') + la consulta en listing_inquiries vinculada al contacto.
 * Reutiliza las tablas del CRM de la Etapa 3: no hay tabla paralela
 * de leads. Las políticas `*_portal_insert` de la migración 013 son
 * las que permiten estas escrituras como `anon`.
 */
async function createPortalLead(
  listing: Listing,
  input: PortalInquiryFormValues,
  subject: string,
  notes: string,
): Promise<PortalLeadResult> {
  const supabase = requireSupabase();

  // Los ids se generan en el cliente: `anon` no tiene (ni debe tener)
  // permiso SELECT sobre contacts/listing_inquiries, así que un
  // `.select('id')` tras el insert fallaría con "permission denied"
  // aunque el insert en sí esté permitido por las políticas
  // `*_portal_insert` de la migración 013.
  const contactId = crypto.randomUUID();
  const inquiryId = crypto.randomUUID();

  const { error: contactError } = await supabase.from('contacts').insert({
    id: contactId,
    company_id: listing.company_id,
    type: 'person',
    full_name: input.visitorName.trim(),
    email: input.visitorEmail?.trim() || null,
    phone: input.visitorPhone?.trim() || null,
    origin: 'portal',
    status: 'prospect',
  });
  if (contactError) throw new Error(errorMessage(contactError));

  const { error: interactionError } = await supabase.from('contact_interactions').insert({
    company_id: listing.company_id,
    contact_id: contactId,
    user_id: null,
    type: 'note',
    channel: 'portal',
    subject,
    notes,
    occurred_at: new Date().toISOString(),
  });
  if (interactionError) throw new Error(errorMessage(interactionError));

  const { error: inquiryError } = await supabase.from('listing_inquiries').insert({
    id: inquiryId,
    company_id: listing.company_id,
    listing_id: listing.id,
    contact_id: contactId,
    visitor_name: input.visitorName.trim(),
    visitor_email: input.visitorEmail?.trim() || null,
    visitor_phone: input.visitorPhone?.trim() || null,
    message: input.message?.trim() || null,
    status: 'new',
  });
  if (inquiryError) throw new Error(errorMessage(inquiryError));

  return { contactId, inquiryId };
}

/**
 * Envía el formulario de contacto del portal. Falla si el anuncio no
 * está publicado (la política RLS también lo impediría). Registra el
 * evento 'inquiry' en las estadísticas (best effort).
 */
export async function submitPortalInquiry(
  listingId: string,
  input: PortalInquiryFormValues,
): Promise<PortalLeadResult> {
  const listing = await getPublishedListing(listingId);
  if (!listing) throw new Error('Este anuncio ya no está publicado.');

  const title = listing.public_title ?? 'este inmueble';
  const result = await createPortalLead(
    listing,
    input,
    'Consulta desde el portal',
    `Consulta del portal sobre "${title}"${input.message ? `: ${input.message.trim()}` : ' (sin mensaje)'}.`,
  );
  try {
    await recordListingEvent(listingId, 'inquiry');
  } catch {
    // Intencionado: la consulta ya quedó guardada; la estadística es secundaria.
  }
  return result;
}

export interface PortalVisitResult extends PortalLeadResult {
  /** Id de la visita creada, o null si no había corredor asignable: la
   * solicitud queda registrada como consulta y el equipo agenda la
   * visita desde el panel. */
  visitId: string | null;
}

/**
 * Solicita una visita desde la ficha pública. Crea el lead y la
 * consulta (como submitPortalInquiry) y además una visita con el
 * estado inicial del modelo: 'scheduled' (el modelo no tiene
 * 'requested'; ver migración 005). El corredor lo resuelve
 * portal_visit_broker(): el captador activo del inmueble, o si no lo
 * hay, cualquier corredor activo de la empresa.
 */
export async function requestPortalVisit(
  listingId: string,
  input: PortalVisitFormValues,
): Promise<PortalVisitResult> {
  const supabase = requireSupabase();
  const listing = await getPublishedListing(listingId);
  if (!listing) throw new Error('Este anuncio ya no está publicado.');

  const scheduledAt = combineDateTime(input.date, input.time);
  const title = listing.public_title ?? 'este inmueble';
  const result = await createPortalLead(
    listing,
    input,
    'Solicitud de visita desde el portal',
    `Solicita visita a "${title}" el ${input.date} a las ${input.time}` +
      `${input.message ? `: ${input.message.trim()}` : '.'}`,
  );
  try {
    await recordListingEvent(listingId, 'inquiry');
  } catch {
    // Intencionado: la solicitud ya quedó guardada; la estadística es secundaria.
  }

  const { data: brokerId, error: brokerError } = await supabase.rpc('portal_visit_broker', {
    p_listing_id: listingId,
  });
  if (brokerError) throw new Error(errorMessage(brokerError));

  if (!brokerId) return { ...result, visitId: null };

  // Id generado en el cliente (mismo motivo que en createPortalLead:
  // `anon` no tiene SELECT sobre visits y un `.select('id')` fallaría).
  const visitId = crypto.randomUUID();
  const { error: visitError } = await supabase.from('visits').insert({
    id: visitId,
    company_id: listing.company_id,
    property_id: listing.property_id,
    client_id: result.contactId,
    broker_id: brokerId as string,
    scheduled_at: scheduledAt,
    duration_minutes: 60,
    status: 'scheduled',
    next_action: 'Confirmar visita solicitada desde el portal',
    created_by: null,
  });
  if (visitError) throw new Error(errorMessage(visitError));

  return { ...result, visitId };
}
