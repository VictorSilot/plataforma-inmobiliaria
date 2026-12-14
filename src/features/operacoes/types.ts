/**
 * Tipos do módulo de operações (migração 018): vendas/comissões,
 * empresas associadas, regularização, DIMOB e funil/rodízio.
 * Os nomes de campo espelham as colunas do banco (snake_case).
 */

// ---------------------------------------------------------------------------
// Empresas associadas (partner_companies)
// ---------------------------------------------------------------------------

export type PartnerKind = 'construtora' | 'imobiliaria' | 'outro';

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  construtora: 'Construtora',
  imobiliaria: 'Imobiliária',
  outro: 'Outro',
};

export interface PartnerCompany {
  id: string;
  company_id: string;
  kind: PartnerKind;
  name: string;
  cnpj: string | null;
  address: string | null;
  contact_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  logo_path: string | null;
  partnership_terms: string | null;
  commission_percent: number | null;
  documents: unknown[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Operações de venda/locação/regularização e comissões (sales_operations)
// ---------------------------------------------------------------------------

export type OperationType = 'venda' | 'locacao' | 'regularizacao';

export const OPERATION_TYPE_LABELS: Record<OperationType, string> = {
  venda: 'Venda',
  locacao: 'Locação',
  regularizacao: 'Regularização',
};

export type CommissionStatus =
  | 'estimada'
  | 'contratada'
  | 'devengada'
  | 'parcialmente_recebida'
  | 'recebida'
  | 'pendente'
  | 'cancelada';

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  estimada: 'Estimada',
  contratada: 'Contratada',
  devengada: 'Devengada (a receber)',
  parcialmente_recebida: 'Parcialmente recebida',
  recebida: 'Recebida',
  pendente: 'Pendente',
  cancelada: 'Cancelada',
};

export interface CommissionParticipant {
  name: string;
  percent: number;
  amount: number;
}

export interface SalesOperation {
  id: string;
  company_id: string;
  operation_type: OperationType;
  property_id: string | null;
  buyer_id: string | null;
  seller_id: string | null;
  broker_id: string | null;
  partner_company_id: string | null;
  property_value: number | null;
  commission_percent: number | null;
  commission_total: number | null;
  commission_net: number | null;
  commission_status: CommissionStatus;
  participants: CommissionParticipant[];
  expenses: number;
  amount_received: number;
  monthly_rent: number | null;
  admin_percent: number | null;
  closed_at: string | null;
  expected_payment_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Regularização de imóveis (regularization_cases)
// ---------------------------------------------------------------------------

export type RegularizationStage =
  | 'recepcao'
  | 'analise'
  | 'irregularidades'
  | 'orcamento'
  | 'contratacao'
  | 'tramitacao'
  | 'acompanhamento'
  | 'conclusao';

export const REGULARIZATION_STAGES: RegularizationStage[] = [
  'recepcao',
  'analise',
  'irregularidades',
  'orcamento',
  'contratacao',
  'tramitacao',
  'acompanhamento',
  'conclusao',
];

export const REGULARIZATION_STAGE_LABELS: Record<RegularizationStage, string> = {
  recepcao: 'Recepção',
  analise: 'Análise documental',
  irregularidades: 'Irregularidades',
  orcamento: 'Orçamento',
  contratacao: 'Contratação',
  tramitacao: 'Tramitação',
  acompanhamento: 'Acompanhamento',
  conclusao: 'Conclusão',
};

export interface RegularizationHistoryEntry {
  at: string;
  from_stage: string | null;
  to_stage: string;
  note?: string;
  by?: string | null;
}

export interface RegularizationCase {
  id: string;
  company_id: string;
  contact_id: string | null;
  property_id: string | null;
  procedure_type: string;
  matricula: string | null;
  registry_office: string | null;
  escritura: string | null;
  iptu: string | null;
  documents_available: string[];
  pendencies: string[];
  agencies: string | null;
  professionals: string | null;
  costs: number | null;
  fees: number | null;
  amount_paid: number;
  deadline: string | null;
  stage: RegularizationStage;
  next_actions: string | null;
  history: RegularizationHistoryEntry[];
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// DIMOB (dimob_records) — consolidação interna; transmissão é externa
// ---------------------------------------------------------------------------

export type DimobRecordType = 'locacao' | 'intermediacao';

export const DIMOB_RECORD_TYPE_LABELS: Record<DimobRecordType, string> = {
  locacao: 'Locação',
  intermediacao: 'Intermediação (venda)',
};

export interface DimobRecord {
  id: string;
  company_id: string;
  year: number;
  month: number;
  record_type: DimobRecordType;
  owner_id: string | null;
  tenant_id: string | null;
  property_id: string | null;
  rental_contract_id: string | null;
  rent_value: number | null;
  commission_value: number | null;
  validation_notes: string | null;
  transmitted_at: string | null;
  receipt_note: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Funil e rodízio (contacts.funnel_* + funnel_history + rodizio_*)
// ---------------------------------------------------------------------------

export type FunnelOperation = 'venda' | 'locacao' | 'regularizacao' | 'financiamento';

export const FUNNEL_OPERATIONS: FunnelOperation[] = [
  'venda',
  'locacao',
  'regularizacao',
  'financiamento',
];

export const FUNNEL_OPERATION_LABELS: Record<FunnelOperation, string> = {
  venda: 'Venda',
  locacao: 'Locação',
  regularizacao: 'Regularização',
  financiamento: 'Financiamento',
};

export const FUNNEL_STAGES = [
  'novo_contato',
  'qualificacao',
  'visita',
  'proposta',
  'negociacao',
  'documentacao',
  'fechado',
  'perdido',
] as const;

export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export const FUNNEL_STAGE_LABELS: Record<FunnelStage, string> = {
  novo_contato: 'Novo contato',
  qualificacao: 'Qualificação',
  visita: 'Visita / atendimento',
  proposta: 'Proposta',
  negociacao: 'Negociação',
  documentacao: 'Documentação',
  fechado: 'Fechado',
  perdido: 'Perdido',
};

export interface FunnelContact {
  id: string;
  full_name: string;
  cpf: string | null;
  cnpj: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  funnel_operation: string | null;
  funnel_stage: string | null;
  responsible_broker_id: string | null;
  created_at: string;
}

export interface RodizioConfig {
  id: string;
  company_id: string;
  broker_ids: string[];
  is_active: boolean;
  next_index: number;
  alert_hours: number | null;
  created_at: string;
  updated_at: string;
}

export interface RodizioAssignment {
  id: string;
  company_id: string;
  contact_id: string;
  broker_id: string | null;
  assigned_by: string | null;
  reason: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Opções para selects (contatos, imóveis, corretores)
// ---------------------------------------------------------------------------

export interface ContactOption {
  id: string;
  full_name: string;
  cpf: string | null;
  cnpj: string | null;
}

export interface PropertyOption {
  id: string;
  code: string;
  title: string;
  commercial_code: string | null;
  partner_company_id: string | null;
  sale_price: number | null;
  rent_price: number | null;
  status: string;
}

export interface BrokerOption {
  id: string;
  full_name: string;
  creci: string;
  status: string;
}
