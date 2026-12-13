/**
 * Tipos do módulo de imóveis e captações (Etapa 4).
 *
 * Os nomes e colunas coincidem com docs/modelo-de-datos.md §5 e com
 * db/migrations/001 (properties, property_media, captures) e 004
 * (property_history). Estes tipos são locais do módulo: src/types/database.ts
 * só cobre as tabelas da Etapa 2 e será substituído por tipos gerados
 * a partir do Supabase em uma etapa posterior.
 *
 * NOTA — captações e corretores: a tabela `brokers` ainda não existe
 * (chega na Etapa 5, migração 005) e `captures.broker_id` é um uuid
 * sem FK. Até então o "corretor captador" é um usuário da
 * empresa com o perfil `corredor` (ver services/brokers.ts): o formulário
 * de captação salva o `profiles.id` desse usuário em
 * `captures.broker_id`. Quando a Etapa 5 criar `brokers`, será preciso
 * migrar esses valores para `brokers.id` (um broker é um usuário com CRECI;
 * ver modelo §11.1) e adicionar a FK. Não se inventa aqui nenhuma tabela
 * `brokers` provisória.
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

/** Características variáveis do imóvel (properties.features, jsonb). */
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

/** Condições de negociação livres (properties.negotiation_terms, jsonb). */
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
  /** Caminho no Supabase Storage. Se começar com `pendiente/`, o upload ao
   * Storage não foi concluído (ver services/photos.ts): o metadado ficou
   * salvo, mas o arquivo deve ser enviado novamente. */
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
  /** Até a Etapa 5: profiles.id do usuário com perfil `corredor`.
   * A partir da Etapa 5: brokers.id (ver nota no início do arquivo). */
  broker_id: string;
  owner_id: string;
  capture_date: string;
  start_date: string | null;
  end_date: string | null;
  exclusivity: CaptureExclusivity;
  /** % combinado por captação. Sem valor padrão no modelo: é
   * definido pela empresa por captação (não se inventa uma porcentagem). */
  commission_percent: number | null;
  authorization_storage_path: string | null;
  terms: string | null;
  status: CaptureStatus;
  created_at: string;
  updated_at: string;
}

/** Captação com os dados resolvidos para a lista (nomes, não só ids). */
export interface CaptureWithDetails extends Capture {
  property_title: string | null;
  property_code: string | null;
  owner_name: string | null;
  broker_name: string | null;
}

/** Resumo mínimo de um contato para os seletores de proprietário. */
export interface ContactSummary {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  type: string;
  status: string;
}

/** Usuário da empresa com o perfil `corredor` (corretor captador
 * provisório até existir a tabela `brokers` na Etapa 5). */
export interface BrokerUser {
  id: string;
  full_name: string;
  email: string;
}

/** Filtros da busca avançada de imóveis. */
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
  commercial: 'Imóvel comercial',
  rural: 'Rural',
  studio: 'Studio',
  townhouse: 'Sobrado',
  other: 'Outro',
};

export const PROPERTY_PURPOSE_LABELS: Record<PropertyPurpose, string> = {
  sale: 'Venda',
  rent: 'Aluguel',
  sale_and_rent: 'Venda e aluguel',
  administration: 'Administração',
  appraisal: 'Avaliação',
  capture: 'Captação',
};

export const PROPERTY_STATUS_LABELS: Record<PropertyStatus, string> = {
  available: 'Disponível',
  reserved: 'Reservado',
  rented: 'Alugado',
  sold: 'Vendido',
  under_negotiation: 'Em negociação',
  capture: 'Em captação',
  inactive: 'Inativo',
  archived: 'Arquivado',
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
  new: 'Novo',
  excellent: 'Excelente',
  good: 'Bom',
  regular: 'Regular',
  needs_renovation: 'Precisa de reforma',
};

export const CAPTURE_STATUS_LABELS: Record<CaptureStatus, string> = {
  active: 'Ativa',
  expired: 'Vencida',
  cancelled: 'Cancelada',
  converted: 'Convertida',
  pending_signature: 'Pendente de assinatura',
};

export const CAPTURE_EXCLUSIVITY_LABELS: Record<CaptureExclusivity, string> = {
  exclusive: 'Exclusiva',
  non_exclusive: 'Não exclusiva',
};

export const PROPERTY_FEATURE_LABELS: Record<keyof PropertyFeatures, string> = {
  piscina: 'Piscina',
  churrasqueira: 'Churrasqueira',
  mobiliado: 'Mobiliado',
  energia_solar: 'Energia solar',
  ar_condicionado: 'Ar-condicionado',
  garagem_coberta: 'Garagem coberta',
  portaria: 'Portaria',
  area_de_lazer: 'Área de lazer',
  aceita_pets: 'Aceita pets',
  varanda_gourmet: 'Varanda gourmet',
};

/** Prefixo do código automático do imóvel conforme seu tipo (ex.: APT-0001). */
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

/** Gera um código de imóvel (tipo + 4 dígitos). A unicidade por
 * empresa é garantida pela restrição UNIQUE (company_id, code). */
export function generatePropertyCode(type: PropertyType): string {
  const digits = String(Math.floor(1000 + Math.random() * 9000));
  return `${PROPERTY_CODE_PREFIXES[type]}-${digits}`;
}

/** Preço principal conforme a finalidade: venda → sale_price, demais → rent_price. */
export function mainPrice(property: Property): number | null {
  if (property.purpose === 'sale') return property.sale_price;
  if (property.purpose === 'rent' || property.purpose === 'administration') return property.rent_price;
  return property.sale_price ?? property.rent_price;
}
