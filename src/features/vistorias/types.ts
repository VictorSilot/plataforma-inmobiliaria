/**
 * Tipos de vistorias de entrada y salida (Etapa 8).
 *
 * Coinciden con las tablas de la migración 008 y con el modelo de datos
 * §9, más dos extensiones documentadas en la migración:
 * - Confirmación por parte en inspections (nombre + fecha/hora de
 *   propietario, inquilino e inspector). Es un registro interno de
 *   aceptación, no una firma electrónica certificada.
 * - comparison_note en inspection_items: nota HUMANA opcional sobre la
 *   diferencia de un ítem respecto a la vistoria de entrada. La
 *   plataforma nunca la rellena sola.
 *
 * No hay ninguna valoración de daños en dinero en esta etapa (eso es la
 * Etapa 9, como reparación/reembolso) ni conclusiones automáticas
 * sobre responsabilidad: la comparación solo registra hechos y
 * diferencias.
 */

export type InspectionType = 'entry' | 'exit' | 'periodic';

export type InspectionStatus = 'scheduled' | 'in_progress' | 'done' | 'cancelled';

export type ItemCondition = 'new' | 'excellent' | 'good' | 'regular' | 'damaged' | 'missing';

export const INSPECTION_TYPE_LABELS: Record<InspectionType, string> = {
  entry: 'Entrada',
  exit: 'Salida',
  periodic: 'Periódica',
};

export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  scheduled: 'Programada',
  in_progress: 'En curso',
  done: 'Realizada',
  cancelled: 'Cancelada',
};

export const ITEM_CONDITION_LABELS: Record<ItemCondition, string> = {
  new: 'Nuevo',
  excellent: 'Excelente',
  good: 'Bueno',
  regular: 'Regular',
  damaged: 'Dañado',
  missing: 'Faltante',
};

export interface Inspection {
  id: string;
  company_id: string;
  property_id: string;
  rental_contract_id: string | null;
  type: InspectionType;
  inspector_id: string | null;
  inspection_date: string;
  status: InspectionStatus;
  general_notes: string | null;
  pdf_storage_path: string | null;
  confirmed_by_owner_name: string | null;
  confirmed_by_owner_at: string | null;
  confirmed_by_tenant_name: string | null;
  confirmed_by_tenant_at: string | null;
  confirmed_by_inspector_name: string | null;
  confirmed_by_inspector_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InspectionItem {
  id: string;
  company_id: string;
  inspection_id: string;
  room: string;
  element: string;
  condition: ItemCondition;
  description: string | null;
  photo_storage_paths: string[];
  comparison_note: string | null;
  created_at: string;
  updated_at: string;
}

/** Vistoria con inmueble, alquiler e inspector resueltos para listados. */
export interface InspectionWithRelations extends Inspection {
  property_code: string;
  property_title: string;
  rental_label: string | null;
  inspector_name: string | null;
}

/** Vistoria con sus ítems (ficha y comparador). */
export interface InspectionWithItems extends Inspection {
  items: InspectionItem[];
}

/** Parte que puede confirmar una vistoria. */
export type ConfirmationParty = 'owner' | 'tenant' | 'inspector';

export const CONFIRMATION_PARTY_LABELS: Record<ConfirmationParty, string> = {
  owner: 'Propietario',
  tenant: 'Inquilino',
  inspector: 'Inspector',
};

/** Opciones de los desplegables del formulario de vistoria. */
export interface InspectionOptions {
  rentals: Array<{
    id: string;
    property_id: string;
    property_code: string;
    property_title: string;
    tenant_name: string;
    status: string;
  }>;
  properties: Array<{ id: string; code: string; title: string }>;
  inspectors: Array<{ id: string; full_name: string }>;
}
