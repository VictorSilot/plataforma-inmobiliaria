/**
 * Tipos del módulo de inmuebles y captaciones (Etapa 4).
 *
 * Los nombres y columnas coinciden con docs/modelo-de-datos.md §5 y con
 * db/migrations/001 (properties, property_media, captures) y 004
 * (property_history). Estos tipos son locales al módulo: src/types/database.ts
 * solo cubre las tablas de la Etapa 2 y se sustituirá por tipos generados
 * desde Supabase en una etapa posterior.
 *
 * NOTA — captaciones y corredores: la tabla `brokers` no existe todavía
 * (llega en la Etapa 5, migración 005) y `captures.broker_id` es un uuid
 * sin FK. Hasta entonces el "corredor captador" es un usuario de la
 * empresa con el rol `corredor` (ver services/brokers.ts): el formulario
 * de captación guarda el `profiles.id` de ese usuario en
 * `captures.broker_id`. Cuando la Etapa 5 cree `brokers`, habrá que
 * migrar esos valores a `brokers.id` (un broker es un usuario con CRECI;
 * ver modelo §11.1) y añadir la FK. No se inventa aquí ninguna tabla
 * `brokers` provisional.
 */

export type PropertyType =
  | 'house'
  | 'apartment'
  | 'land'
  | 'commercial'
  | 'rural'
  | 'studio'
  | 'townhouse'
  | 'other';

export type PropertyPurpose =
  | 'sale'
  | 'rent'
  | 'sale_and_rent'
  | 'administration'
  | 'appraisal'
  | 'capture';

export type PropertyStatus =
  | 'available'
  | 'reserved'
  | 'rented'
  | 'sold'
  | 'under_negotiation'
  | 'capture'
  | 'inactive'
  | 'archived';

export type PropertyCondition = 'new' | 'excellent' | 'good' | 'regular' | 'needs_renovation';

export type CaptureStatus = 'active' | 'expired' | 'cancelled' | 'converted' | 'pending_signature';

export type CaptureExclusivity = 'exclusive' | 'non_exclusive';

export type PropertyHistoryEventType =
  | 'price_change'
  | 'status_change'
  | 'owner_change'
  | 'note'
  | 'other';

export type MediaType = 'photo' | 'video' | 'floor_plan' | 'document';

/** Características variables del inmueble (properties.features, jsonb). */
export interface PropertyFeatures {
  piscina?: boolean;
  churrasqueira?: boolean;
  mobiliado?: boolean;
  energia_solar?: boolean;
  ar_condicionado?: boolean;
  garagem_coberta?: boolean;
  portaria?: boolean;
  area_de_lazer?: boolean;
  aceita_pets?: boolean;
  varanda_gourmet?: boolean;
}

/** Condiciones de negociación libres (properties.negotiation_terms, jsonb). */
export interface NegotiationTerms {
  acepta_permuta?: boolean;
  acepta_financiacion?: boolean;
  entrada_minima?: number | null;
}

export interface Property {
  id: string;
  company_id: string;
  code: string;
  title: string;
  description: string | null;
  type: PropertyType;
  purpose: PropertyPurpose;
  status: PropertyStatus;
  condition: PropertyCondition | null;
  owner_id: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
  registration_number: string | null;
  iptu_number: string | null;
  iptu_value: number | null;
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
  negotiation_terms: NegotiationTerms;
  created_at: string;
  updated_at: string;
}

export interface PropertyMedia {
  id: string;
  company_id: string;
  property_id: string;
  media_type: MediaType;
  /** Ruta en Supabase Storage. Si empieza por `pendiente/`, la subida a
   * Storage no se completó (ver services/photos.ts): el metadato quedó
   * guardado, pero el archivo debe volver a subirse. */
  storage_path: string;
  file_name: string | null;
  mime_type: string | null;
  sort_order: number;
  is_cover: boolean;
  caption: string | null;
  created_at: string;
  updated_at: string;
}

export interface PropertyHistory {
  id: string;
  company_id: string;
  property_id: string;
  user_id: string | null;
  event_type: PropertyHistoryEventType;
  description: string;
  old_value: string | null;
  new_value: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface Capture {
  id: string;
  company_id: string;
  property_id: string;
  /** Hasta la Etapa 5: profiles.id del usuario con rol `corredor`.
   * Desde la Etapa 5: brokers.id (ver nota al inicio del archivo). */
  broker_id: string;
  owner_id: string;
  capture_date: string;
  start_date: string | null;
  end_date: string | null;
  exclusivity: CaptureExclusivity;
  /** % pactado por captación. Sin valor por defecto en el modelo: lo
   * define la empresa por captación (no se inventa un porcentaje). */
  commission_percent: number | null;
  authorization_storage_path: string | null;
  terms: string | null;
  status: CaptureStatus;
  created_at: string;
  updated_at: string;
}

/** Captación con los datos resueltos para la lista (nombres, no solo ids). */
export interface CaptureWithDetails extends Capture {
  property_title: string | null;
  property_code: string | null;
  owner_name: string | null;
  broker_name: string | null;
}

/** Resumen mínimo de un contacto para los selectores de propietario. */
export interface ContactSummary {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  type: string;
  status: string;
}

/** Usuario de la empresa con el rol `corredor` (corredor captador
 * provisional hasta que exista la tabla `brokers` en la Etapa 5). */
export interface BrokerUser {
  id: string;
  full_name: string;
  email: string;
}

/** Filtros de la búsqueda avanzada de inmuebles. */
export interface PropertyFilters {
  search?: string;
  type?: PropertyType;
  purpose?: PropertyPurpose;
  status?: PropertyStatus;
  neighborhood?: string;
  city?: string;
  minValue?: number;
  maxValue?: number;
}

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  house: 'Casa',
  apartment: 'Apartamento',
  land: 'Terreno',
  commercial: 'Local comercial',
  rural: 'Rural',
  studio: 'Estudio',
  townhouse: 'Casa adosada',
  other: 'Otro',
};

export const PROPERTY_PURPOSE_LABELS: Record<PropertyPurpose, string> = {
  sale: 'Venta',
  rent: 'Alquiler',
  sale_and_rent: 'Venta y alquiler',
  administration: 'Administración',
  appraisal: 'Tasación',
  capture: 'Captación',
};

export const PROPERTY_STATUS_LABELS: Record<PropertyStatus, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  rented: 'Alquilado',
  sold: 'Vendido',
  under_negotiation: 'En negociación',
  capture: 'En captación',
  inactive: 'Inactivo',
  archived: 'Archivado',
};

export const PROPERTY_STATUS_BADGE: Record<
  PropertyStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  available: 'success',
  reserved: 'warning',
  rented: 'info',
  sold: 'default',
  under_negotiation: 'warning',
  capture: 'info',
  inactive: 'default',
  archived: 'danger',
};

export const PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  new: 'Nuevo',
  excellent: 'Excelente',
  good: 'Bueno',
  regular: 'Regular',
  needs_renovation: 'Necesita reforma',
};

export const CAPTURE_STATUS_LABELS: Record<CaptureStatus, string> = {
  active: 'Activa',
  expired: 'Vencida',
  cancelled: 'Cancelada',
  converted: 'Convertida',
  pending_signature: 'Pendiente de firma',
};

export const CAPTURE_EXCLUSIVITY_LABELS: Record<CaptureExclusivity, string> = {
  exclusive: 'Exclusiva',
  non_exclusive: 'No exclusiva',
};

export const PROPERTY_FEATURE_LABELS: Record<keyof PropertyFeatures, string> = {
  piscina: 'Piscina',
  churrasqueira: 'Churrasqueira',
  mobiliado: 'Mobiliado',
  energia_solar: 'Energía solar',
  ar_condicionado: 'Aire acondicionado',
  garagem_coberta: 'Garaje cubierto',
  portaria: 'Portería',
  area_de_lazer: 'Área de ocio',
  aceita_pets: 'Acepta mascotas',
  varanda_gourmet: 'Varanda gourmet',
};

/** Prefijo del código automático del inmueble según su tipo (p. ej. APT-0001). */
export const PROPERTY_CODE_PREFIXES: Record<PropertyType, string> = {
  house: 'CAS',
  apartment: 'APT',
  land: 'TER',
  commercial: 'COM',
  rural: 'RUR',
  studio: 'STU',
  townhouse: 'SOB',
  other: 'IMV',
};

/** Genera un código de inmueble (tipo + 4 dígitos). La unicidad por
 * empresa la garantiza la restricción UNIQUE (company_id, code). */
export function generatePropertyCode(type: PropertyType): string {
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${PROPERTY_CODE_PREFIXES[type]}-${digits}`;
}

/** Precio principal según la finalidad: venta → sale_price, resto → rent_price. */
export function mainPrice(property: Property): number | null {
  if (property.purpose === 'sale') return property.sale_price;
  if (property.purpose === 'rent' || property.purpose === 'administration') return property.rent_price;
  return property.sale_price ?? property.rent_price;
}
