/**
 * Tipos do módulo de avaliações imobiliárias e PTAM (Etapa 10).
 *
 * Espelham as colunas de `valuations`, `comparables` e
 * `valuation_items` (migração 010, modelo §12). A aprovação do
 * PTAM (`approved_by`/`approved_at`) é uma ampliação documentada na
 * migração 010: o plano da Etapa 10 exige que o PTAM seja
 * RASCUNHO até que um profissional o aprove na aplicação.
 *
 * REGRAS DE OURO DE ESTE MÓDULO:
 * - Nenhum comparável entra no cálculo sem fonte registrada.
 * - Nenhum valor de mercado se inventa: os comparáveis são fornecidos pelo
 *   usuário ou carregados a partir de fontes que ele indique.
 * - O método de cálculo é a média simples dos valores
 *   ajustados (decisão 10 do plano, PENDENTE de confirmação por
 *   Victor). Não há ponderação inventada. A função fica isolada
 *   em services/calculation.ts para poder substituí-la.
 * - O valor concluído só é final quando um profissional o aprove
 *   na aplicação (approved_by/approved_at). A IA nunca aprova.
 */

/** Finalidade da avaliação (modelo §2, enum valuation_purpose). */
export type ValuationPurpose =
  | 'sale'
  | 'purchase'
  | 'rent'
  | 'judicial'
  | 'financing'
  | 'insurance'
  | 'inventory'
  | 'other';

/** Método de avaliação (modelo §2, enum valuation_method). */
export type ValuationMethod = 'comparative' | 'income' | 'cost' | 'mixed';

/** Estado da avaliação (modelo §2, enum valuation_status). */
export type ValuationStatus = 'requested' | 'in_progress' | 'done' | 'delivered' | 'cancelled';

/** Fonte de um comparável (modelo §2, enum comparable_source). */
export type ComparableSource = 'portal' | 'internal' | 'registry' | 'broker' | 'other';

/** Tipo de imóvel (enum property_type, modelo §2). */
export type PropertyType =
  | 'house'
  | 'apartment'
  | 'land'
  | 'commercial'
  | 'rural'
  | 'studio'
  | 'townhouse'
  | 'other';

/** Estado de conservação (enum property_condition, modelo §2). */
export type PropertyCondition = 'new' | 'excellent' | 'good' | 'regular' | 'needs_renovation';

/** Dados de mercado de referência (coluna `market_data`, jsonb). */
export interface ValuationMarketData {
  /** Nome do índice de referência usado, se houver. */
  indice_referencia?: string;
  /** Fonte dos dados de mercado, se houver. */
  fuente_datos_mercado?: string;
}

export interface Valuation {
  id: string;
  company_id: string;
  property_id: string | null;
  requester_id: string;
  appraiser_id: string | null;
  purpose: ValuationPurpose;
  method: ValuationMethod;
  market_data: ValuationMarketData;
  conclusion_value: number | null;
  conclusion_notes: string | null;
  status: ValuationStatus;
  pdf_storage_path: string | null;
  requested_at: string;
  delivered_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Comparable {
  id: string;
  company_id: string;
  valuation_id: string | null;
  property_id: string | null;
  source: ComparableSource;
  address_neighborhood: string | null;
  address_city: string | null;
  type: PropertyType | null;
  total_area_m2: number | null;
  built_area_m2: number | null;
  bedrooms: number | null;
  condition: PropertyCondition | null;
  value: number;
  value_per_m2: number | null;
  reference_date: string | null;
  source_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ValuationItem {
  id: string;
  company_id: string;
  valuation_id: string;
  comparable_id: string | null;
  description: string;
  factor: number | null;
  adjusted_value: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Avaliação com suas relações resueltas para a interface. */
export interface ValuationWithRelations extends Valuation {
  property_code: string | null;
  property_title: string | null;
  property_address: string;
  property_type: PropertyType | null;
  property_condition: PropertyCondition | null;
  property_total_area_m2: number | null;
  property_built_area_m2: number | null;
  property_bedrooms: number | null;
  requester_name: string;
  appraiser_name: string | null;
  appraiser_creci: string | null;
  approved_by_name: string | null;
  comparables_count: number;
}

/** Opciones para os listas suspensas do formulário de avaliação. */
export interface ValuationOptions {
  properties: Array<{
    id: string;
    code: string;
    title: string;
    address_neighborhood: string | null;
    address_city: string | null;
    type: PropertyType;
    condition: PropertyCondition | null;
    total_area_m2: number | null;
    built_area_m2: number | null;
    bedrooms: number;
  }>;
  contacts: Array<{ id: string; full_name: string; phone: string | null }>;
  appraisers: Array<{ id: string; full_name: string; creci: string; creci_state: string }>;
}

/** Foto do imóvel (property_media) para mostrar na avaliação. */
export interface ValuationPropertyPhoto {
  id: string;
  storage_path: string;
  file_name: string | null;
  caption: string | null;
  is_cover: boolean;
}

/** Filtros da biblioteca de comparáveis. */
export interface ComparableFilters {
  neighborhood?: string;
  type?: PropertyType;
  minArea?: number;
  maxArea?: number;
  bedrooms?: number;
  condition?: PropertyCondition;
  minValue?: number;
  maxValue?: number;
  referenceDateFrom?: string;
  referenceDateTo?: string;
  /** Se é true, só comparáveis da biblioteca (sem avaliação). */
  libraryOnly?: boolean;
}

export const VALUATION_PURPOSE_LABELS: Record<ValuationPurpose, string> = {
  sale: 'Venda',
  purchase: 'Compra',
  rent: 'Locação',
  judicial: 'Judicial',
  financing: 'Financiamento',
  insurance: 'Seguro',
  inventory: 'Inventário',
  other: 'Outra',
};

export const VALUATION_METHOD_LABELS: Record<ValuationMethod, string> = {
  comparative: 'Comparativo de mercado',
  income: 'Renda (capitalização)',
  cost: 'Custo de reposição',
  mixed: 'Misto',
};

export const VALUATION_STATUS_LABELS: Record<ValuationStatus, string> = {
  requested: 'Solicitada',
  in_progress: 'Em andamento',
  done: 'Concluída',
  delivered: 'Entregue',
  cancelled: 'Cancelada',
};

export const COMPARABLE_SOURCE_LABELS: Record<ComparableSource, string> = {
  portal: 'Portal imobiliário',
  internal: 'Base interna',
  registry: 'Registro / Cartório',
  broker: 'Corretor colega',
  other: 'Outra fonte',
};

export const VALUATION_PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  house: 'Casa',
  apartment: 'Apartamento',
  land: 'Terreno',
  commercial: 'Comercial',
  rural: 'Rural',
  studio: 'Estúdio',
  townhouse: 'Casa geminada',
  other: 'Outro',
};

export const VALUATION_PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  new: 'Novo',
  excellent: 'Excelente',
  good: 'Bom',
  regular: 'Regular',
  needs_renovation: 'Precisa de reforma',
};

/** Estado do PTAM derivado da aprovação (não é uma coluna). */
export type PtamStatus = 'draft' | 'approved';

/**
 * O PTAM é RASCUNHO enquanto não houver aprovação registrada
 * (approved_at NULL). Só é final quando um profissional o aprove
 * na aplicação. Esta função é a única que decide se um PTAM é
 * apresentado como final.
 */
export function ptamStatus(valuation: Pick<Valuation, 'approved_at'>): PtamStatus {
  return valuation.approved_at ? 'approved' : 'draft';
}

/** O PTAM de esta avaliação é final (aprovado por um humano)? */
export function isPtamApproved(valuation: Pick<Valuation, 'approved_at'>): boolean {
  return ptamStatus(valuation) === 'approved';
}

export const PTAM_STATUS_LABELS: Record<PtamStatus, string> = {
  draft: 'RASCUNHO — pendente de aprovação',
  approved: 'Aprovado',
};
