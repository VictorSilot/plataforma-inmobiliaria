/**
 * Tipos del módulo de evaluaciones inmobiliarias y PTAM (Etapa 10).
 *
 * Espejan las columnas de `valuations`, `comparables` y
 * `valuation_items` (migración 010, modelo §12). La aprobación del
 * PTAM (`approved_by`/`approved_at`) es una ampliación documentada en
 * la migración 010: el plan de la Etapa 10 exige que el PTAM sea
 * BORRADOR hasta que un profesional lo apruebe en la aplicación.
 *
 * REGLAS DE ORO DE ESTE MÓDULO:
 * - Ningún comparable entra en el cálculo sin fuente registrada.
 * - Ningún valor de mercado se inventa: los comparables los aporta
 *   el usuario o se cargan desde fuentes que él indique.
 * - El método de cálculo es el promedio simple de los valores
 *   ajustados (decisión 10 del plan, PENDIENTE de confirmación por
 *   Victor). No hay ponderación inventada. La función vive aislada
 *   en services/calculation.ts para poder sustituirla.
 * - El valor concluido solo es final cuando un profesional lo aprueba
 *   en la aplicación (approved_by/approved_at). La IA nunca aprueba.
 */

/** Finalidad de la evaluación (modelo §2, enum valuation_purpose). */
export type ValuationPurpose =
  | 'sale'
  | 'purchase'
  | 'rent'
  | 'judicial'
  | 'financing'
  | 'insurance'
  | 'inventory'
  | 'other';

/** Método de evaluación (modelo §2, enum valuation_method). */
export type ValuationMethod = 'comparative' | 'income' | 'cost' | 'mixed';

/** Estado de la evaluación (modelo §2, enum valuation_status). */
export type ValuationStatus = 'requested' | 'in_progress' | 'done' | 'delivered' | 'cancelled';

/** Fuente de un comparable (modelo §2, enum comparable_source). */
export type ComparableSource = 'portal' | 'internal' | 'registry' | 'broker' | 'other';

/** Tipo de inmueble (enum property_type, modelo §2). */
export type PropertyType =
  | 'house'
  | 'apartment'
  | 'land'
  | 'commercial'
  | 'rural'
  | 'studio'
  | 'townhouse'
  | 'other';

/** Estado de conservación (enum property_condition, modelo §2). */
export type PropertyCondition = 'new' | 'excellent' | 'good' | 'regular' | 'needs_renovation';

/** Datos de mercado de referencia (columna `market_data`, jsonb). */
export interface ValuationMarketData {
  /** Nombre del índice de referencia usado, si lo hay. */
  indice_referencia?: string;
  /** Fuente de los datos de mercado, si la hay. */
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

/** Evaluación con sus relaciones resueltas para la interfaz. */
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

/** Opciones para los desplegables del formulario de evaluación. */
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

/** Foto del inmueble (property_media) para mostrar en la evaluación. */
export interface ValuationPropertyPhoto {
  id: string;
  storage_path: string;
  file_name: string | null;
  caption: string | null;
  is_cover: boolean;
}

/** Filtros de la biblioteca de comparables. */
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
  /** Si es true, solo comparables de la biblioteca (sin evaluación). */
  libraryOnly?: boolean;
}

export const VALUATION_PURPOSE_LABELS: Record<ValuationPurpose, string> = {
  sale: 'Venta',
  purchase: 'Compra',
  rent: 'Alquiler',
  judicial: 'Judicial',
  financing: 'Financiación',
  insurance: 'Seguro',
  inventory: 'Inventario',
  other: 'Otra',
};

export const VALUATION_METHOD_LABELS: Record<ValuationMethod, string> = {
  comparative: 'Comparativo de mercado',
  income: 'Renta (capitalización)',
  cost: 'Costo de reposición',
  mixed: 'Mixto',
};

export const VALUATION_STATUS_LABELS: Record<ValuationStatus, string> = {
  requested: 'Solicitada',
  in_progress: 'En curso',
  done: 'Concluida',
  delivered: 'Entregada',
  cancelled: 'Cancelada',
};

export const COMPARABLE_SOURCE_LABELS: Record<ComparableSource, string> = {
  portal: 'Portal inmobiliario',
  internal: 'Base interna',
  registry: 'Registro / Cartório',
  broker: 'Corretor colega',
  other: 'Otra fuente',
};

export const VALUATION_PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  house: 'Casa',
  apartment: 'Apartamento',
  land: 'Terreno',
  commercial: 'Local comercial',
  rural: 'Rural',
  studio: 'Estudio',
  townhouse: 'Casa adosada',
  other: 'Otro',
};

export const VALUATION_PROPERTY_CONDITION_LABELS: Record<PropertyCondition, string> = {
  new: 'Nuevo',
  excellent: 'Excelente',
  good: 'Bueno',
  regular: 'Regular',
  needs_renovation: 'Necesita reforma',
};

/** Estado del PTAM derivado de la aprobación (no es una columna). */
export type PtamStatus = 'draft' | 'approved';

/**
 * El PTAM es BORRADOR mientras no haya aprobación registrada
 * (approved_at NULL). Solo es final cuando un profesional lo aprueba
 * en la aplicación. Esta función es la única que decide si un PTAM se
 * presenta como final.
 */
export function ptamStatus(valuation: Pick<Valuation, 'approved_at'>): PtamStatus {
  return valuation.approved_at ? 'approved' : 'draft';
}

/** ¿El PTAM de esta evaluación es final (aprobado por un humano)? */
export function isPtamApproved(valuation: Pick<Valuation, 'approved_at'>): boolean {
  return ptamStatus(valuation) === 'approved';
}

export const PTAM_STATUS_LABELS: Record<PtamStatus, string> = {
  draft: 'BORRADOR — pendiente de aprobación',
  approved: 'Aprobado',
};
