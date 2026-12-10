/**
 * Tipos del módulo de portal público (Etapa 13).
 *
 * Los nombres y columnas coinciden con docs/modelo-de-datos.md §15 y con
 * db/migrations/013_portal.sql (listings, listing_stats,
 * listing_inquiries). Los tipos de inmuebles se reutilizan de
 * src/features/inmuebles/types.ts, pero el portal NUNCA expone un
 * Property completo: solo PublicProperty, el subconjunto de columnas
 * de la lista blanca (ver services/publicPortal.ts).
 *
 * NOTA — rutas públicas: las páginas del portal (/portal y
 * /portal/:listingId) deben renderizar SIN sesión. src/routes.tsx hoy
 * solo trata como públicas las rutas de AUTH_PATHS (ver routes.tsx de
 * este módulo): hasta que el coordinador añada '/portal' y
 * '/portal/:listingId' a AUTH_PATHS, estas rutas quedan bajo
 * RequireAuth. Las páginas ya están escritas para funcionar sin
 * sesión (cliente anónimo, sin useCurrentUser).
 */

import type {
  PropertyCondition,
  PropertyFeatures,
  PropertyPurpose,
  PropertyType,
} from '@/features/inmuebles/types';

export type ListingStatus = 'draft' | 'published' | 'paused' | 'sold' | 'rented' | 'archived';

export type InquiryStatus = 'new' | 'contacted' | 'qualified' | 'discarded' | 'converted';

export interface Listing {
  id: string;
  company_id: string;
  property_id: string;
  status: ListingStatus;
  is_featured: boolean;
  priority: number;
  public_title: string | null;
  public_description: string | null;
  /** Solo metadatos SEO públicos; el portal NO lo selecciona (ver lista blanca). */
  seo_data: Record<string, unknown>;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListingStats {
  id: string;
  company_id: string;
  listing_id: string;
  views_count: number;
  contacts_count: number;
  favorites_count: number;
  /** Extensión documentada en la migración 013 (la ficha pide clics). */
  clicks_count: number;
  last_viewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListingInquiry {
  id: string;
  company_id: string;
  listing_id: string;
  contact_id: string | null;
  visitor_name: string;
  visitor_email: string | null;
  visitor_phone: string | null;
  message: string | null;
  status: InquiryStatus;
  created_at: string;
  updated_at: string;
}

/**
 * Subconjunto público y seguro de un inmueble: EXACTAMENTE las columnas
 * de PUBLIC_PROPERTY_COLUMNS (services/publicPortal.ts). Nunca incluye:
 * owner_id, dirección exacta (calle, número, complemento, CEP),
 * coordenadas, matrícula/IPTU, condiciones de negociación ni ningún
 * valor interno. Si se añade una columna aquí, hay que añadirla a la
 * lista blanca del servicio y justificarla.
 */
export interface PublicProperty {
  id: string;
  code: string;
  title: string;
  description: string | null;
  type: PropertyType;
  purpose: PropertyPurpose;
  status: string;
  condition: PropertyCondition | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  total_area_m2: number | null;
  built_area_m2: number | null;
  bedrooms: number;
  suites: number;
  bathrooms: number;
  garages: number;
  features: PropertyFeatures;
  sale_price: number | null;
  rent_price: number | null;
  condo_fee: number | null;
}

/** Foto pública de un inmueble (subconjunto seguro de property_media). */
export interface PublicPropertyPhoto {
  id: string;
  property_id: string;
  media_type: string;
  storage_path: string;
  file_name: string | null;
  sort_order: number;
  is_cover: boolean;
  caption: string | null;
}

/** Tarjeta del portal: anuncio + inmueble público + foto de portada. */
export interface PublicListingCard {
  listing: Listing;
  property: PublicProperty;
  coverPhotoPath: string | null;
}

/** Ficha pública completa: anuncio + inmueble + todas sus fotos. */
export interface PublicListingDetail {
  listing: Listing;
  property: PublicProperty;
  photos: PublicPropertyPhoto[];
}

/** Datos públicos de contacto de la empresa (botón de WhatsApp). */
export interface CompanyPublicContact {
  trade_name: string | null;
  phone: string | null;
}

/** Filtros de la búsqueda pública. */
export interface PortalFilters {
  type?: PropertyType;
  /** 'sale' = venta, 'rent' = alquiler. */
  purpose?: 'sale' | 'rent';
  neighborhood?: string;
  city?: string;
  minValue?: number;
  maxValue?: number;
  /**
   * Búsqueda libre (Etapa 17): texto de la búsqueda de la página
   * principal (`/portal?q=...`). Coincide con barrio, ciudad o título,
   * y con el tipo si el texto es una palabra de tipo conocida.
   */
  text?: string;
}

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  draft: 'Borrador',
  published: 'Publicado',
  paused: 'Pausado',
  sold: 'Vendido',
  rented: 'Alquilado',
  archived: 'Archivado',
};

export const LISTING_STATUS_BADGE: Record<
  ListingStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  draft: 'default',
  published: 'success',
  paused: 'warning',
  sold: 'info',
  rented: 'info',
  archived: 'danger',
};

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  new: 'Nueva',
  contacted: 'Contactado',
  qualified: 'Cualificado',
  discarded: 'Descartado',
  converted: 'Convertido',
};

export const INQUIRY_STATUS_BADGE: Record<
  InquiryStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  new: 'info',
  contacted: 'warning',
  qualified: 'success',
  discarded: 'default',
  converted: 'success',
};

/** Precio principal del anuncio público según su finalidad. */
export function publicMainPrice(property: PublicProperty, purpose?: 'sale' | 'rent'): number | null {
  if (purpose === 'sale') return property.sale_price;
  if (purpose === 'rent') return property.rent_price;
  return property.sale_price ?? property.rent_price;
}
