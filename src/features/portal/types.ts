/**
 * Tipos do módulo de portal público (Etapa 13).
 *
 * Os nomes e as colunas coincidem com docs/modelo-de-datos.md §15 e com
 * db/migrations/013_portal.sql (listings, listing_stats,
 * listing_inquiries). Os tipos de imóveis são reutilizados de
 * src/features/inmuebles/types.ts, mas o portal NUNCA expõe um
 * Property completo: apenas PublicProperty, o subconjunto de colunas
 * da lista branca (ver services/publicPortal.ts).
 *
 * NOTA — rotas públicas: as páginas do portal (/portal e
 * /portal/:listingId) devem renderizar SEM sessão. Hoje, src/routes.tsx
 * só trata como públicas as rotas de AUTH_PATHS (ver routes.tsx deste
 * módulo): até que o coordenador adicione '/portal' e
 * '/portal/:listingId' a AUTH_PATHS, essas rotas ficam sob
 * RequireAuth. As páginas já foram escritas para funcionar sem
 * sessão (cliente anônimo, sem useCurrentUser).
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
  /** Apenas metadados SEO públicos; o portal NÃO os seleciona (ver lista branca). */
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
  /** Extensão documentada na migração 013 (a ficha pede cliques). */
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
 * Subconjunto público e seguro de um imóvel: EXATAMENTE as colunas
 * de PUBLIC_PROPERTY_COLUMNS (services/publicPortal.ts). Nunca inclui:
 * owner_id, endereço exato (rua, número, complemento, CEP),
 * coordenadas, matrícula/IPTU, condições de negociação nem qualquer
 * valor interno. Se uma coluna for adicionada aqui, ela deve ser adicionada à
 * lista branca do serviço e justificada.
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

/** Foto pública de um imóvel (subconjunto seguro de property_media). */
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

/** Card do portal: anúncio + imóvel público + foto de capa. */
export interface PublicListingCard {
  listing: Listing;
  property: PublicProperty;
  coverPhotoPath: string | null;
}

/** Ficha pública completa: anúncio + imóvel + todas as suas fotos. */
export interface PublicListingDetail {
  listing: Listing;
  property: PublicProperty;
  photos: PublicPropertyPhoto[];
}

/** Dados públicos de contato da empresa (botão de WhatsApp). */
export interface CompanyPublicContact {
  trade_name: string | null;
  phone: string | null;
}

/** Filtros da busca pública. */
export interface PortalFilters {
  type?: PropertyType;
  /** 'sale' = venda, 'rent' = aluguel. */
  purpose?: 'sale' | 'rent';
  neighborhood?: string;
  city?: string;
  minValue?: number;
  maxValue?: number;
  /**
   * Busca livre (Etapa 17): texto da busca da página
   * inicial (`/portal?q=...`). Corresponde a bairro, cidade ou título,
   * e ao tipo, se o texto for uma palavra de tipo conhecida.
   */
  text?: string;
}

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  paused: 'Pausado',
  sold: 'Vendido',
  rented: 'Alugado',
  archived: 'Arquivado',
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
  new: 'Nova',
  contacted: 'Contatado',
  qualified: 'Qualificado',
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

/** Preço principal do anúncio público conforme sua finalidade. */
export function publicMainPrice(property: PublicProperty, purpose?: 'sale' | 'rent'): number | null {
  if (purpose === 'sale') return property.sale_price;
  if (purpose === 'rent') return property.rent_price;
  return property.sale_price ?? property.rent_price;
}
