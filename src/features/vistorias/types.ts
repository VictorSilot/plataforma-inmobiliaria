/**
 * Tipos de vistorias de entrada e saída (Etapa 8).
 *
 * Coincidem com as tabelas da migração 008 e com o modelo de dados
 * §9, mais duas extensões documentadas na migração:
 * - Confirmação por parte em inspections (nome + data/hora de
 *   proprietário, locatário e inspetor). É um registro interno de
 *   aceitação, não uma assinatura eletrônica certificada.
 * - comparison_note em inspection_items: nota HUMANA opcional sobre a
 *   diferença de um item em relação à vistoria de entrada. A
 *   plataforma nunca a preenche sozinha.
 *
 * Não há nenhuma avaliação de danos em dinheiro nesta etapa (isso é a
 * Etapa 9, como reparação/reembolso) nem conclusões automáticas
 * sobre responsabilidade: a comparação só registra fatos e
 * diferenças.
 */

export type InspectionType = 'entry' | 'exit' | 'periodic';

export type InspectionStatus = 'scheduled' | 'in_progress' | 'done' | 'cancelled';

export type ItemCondition = 'new' | 'excellent' | 'good' | 'regular' | 'damaged' | 'missing';

export const INSPECTION_TYPE_LABELS: Record<InspectionType, string> = {
  entry: 'Entrada',
  exit: 'Saída',
  periodic: 'Periódica',
};

export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  scheduled: 'Programada',
  in_progress: 'Em andamento',
  done: 'Realizada',
  cancelled: 'Cancelada',
};

export const ITEM_CONDITION_LABELS: Record<ItemCondition, string> = {
  new: 'Novo',
  excellent: 'Excelente',
  good: 'Bom',
  regular: 'Regular',
  damaged: 'Danificado',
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

/** Vistoria com imóvel, locação e inspetor resolvidos para listagens. */
export interface InspectionWithRelations extends Inspection {
  property_code: string;
  property_title: string;
  rental_label: string | null;
  inspector_name: string | null;
}

/** Vistoria com seus itens (ficha e comparador). */
export interface InspectionWithItems extends Inspection {
  items: InspectionItem[];
}

/** Parte que pode confirmar uma vistoria. */
export type ConfirmationParty = 'owner' | 'tenant' | 'inspector';

export const CONFIRMATION_PARTY_LABELS: Record<ConfirmationParty, string> = {
  owner: 'Proprietário',
  tenant: 'Locatário',
  inspector: 'Inspetor',
};

/** Opciones dos listas suspensas do formulário de vistoria. */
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
