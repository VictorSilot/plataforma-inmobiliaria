/**
 * Tipos do módulo de perícias judiciais (Etapa 11).
 *
 * Espelham as colunas de `judicial_cases`, `case_questions`,
 * `case_proceedings` e `case_diligences` (migração 011, modelo §13).
 * As extensões documentadas na migração 011 são:
 * `laudo_status` / `laudo_approved_by` / `laudo_approved_at` /
 * `laudo_draft` (em judicial_cases) e `deadline_resolved_at` /
 * `deadline_resolved_by` (em case_proceedings).
 *
 * REGRAS DE OURO DE ESTE MÓDULO:
 * - Um processo judicial NUNCA se mistura com as avaliações
 *   comerciais (valuations, Etapa 10): são tabelas distintas e este
 *   módulo apenas consulta `judicial_cases`.
 * - O laudo é SEMPRE um rascunho até que o perito o revise e o
 *   aprova na aplicação. A plataforma NUNCA redige conclusões
 *   técnicas por ela mesma: o corpo do laudo se compõe apenas das
 *   seções que o perito escreve (`laudo_draft`) e dos dados do
 *   processo.
 * - Os honorários (fees_value / fees_status) são apenas os valores que
 *   o usuário informa; nunca se inventam nem se calculam por padrão.
 */

export type CaseStatus = 'active' | 'suspended' | 'archived' | 'closed' | 'cancelled';
export type CaseRole = 'plaintiff' | 'defendant' | 'expert' | 'assistant' | 'other';
export type QuestionStatus = 'pending' | 'answered' | 'cancelled';
export type ProceedingType =
  | 'hearing'
  | 'filing'
  | 'decision'
  | 'deadline'
  | 'expert_report'
  | 'other';
export type DiligenceStatus = 'scheduled' | 'done' | 'cancelled' | 'pending';
export type DiligenceType =
  | 'inspection'
  | 'measurement'
  | 'photo'
  | 'interview'
  | 'document_collection'
  | 'other';
export type FinancialStatus = 'pending' | 'paid' | 'partially_paid' | 'overdue' | 'cancelled';
export type LaudoStatus = 'draft' | 'under_review' | 'approved' | 'delivered';

/** Seções do laudo redigidas pelo perito (coluna `laudo_draft`, jsonb). */
export interface LaudoDraftSections {
  introduccion: string;
  metodologia: string;
  conclusion: string;
  aclaraciones: string;
}

export const EMPTY_LAUDO_DRAFT: LaudoDraftSections = {
  introduccion: '',
  metodologia: '',
  conclusion: '',
  aclaraciones: '',
};

export interface JudicialCase {
  id: string;
  company_id: string;
  case_number: string;
  court: string | null;
  vara: string | null;
  comarca: string | null;
  plaintiff_id: string | null;
  defendant_id: string | null;
  plaintiff_lawyer_id: string | null;
  defendant_lawyer_id: string | null;
  expert_id: string | null;
  appointment_date: string | null;
  object: string;
  fees_value: number | null;
  fees_status: FinancialStatus | null;
  report_storage_path: string | null;
  status: CaseStatus;
  laudo_status: LaudoStatus;
  laudo_approved_by: string | null;
  laudo_approved_at: string | null;
  laudo_draft: Partial<LaudoDraftSections>;
  created_at: string;
  updated_at: string;
}

export interface CaseQuestion {
  id: string;
  company_id: string;
  judicial_case_id: string;
  asked_by: CaseRole;
  question_text: string;
  answer_text: string | null;
  status: QuestionStatus;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CaseProceeding {
  id: string;
  company_id: string;
  judicial_case_id: string;
  type: ProceedingType;
  description: string;
  occurred_at: string;
  deadline_at: string | null;
  document_storage_path: string | null;
  created_by: string | null;
  deadline_resolved_at: string | null;
  deadline_resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CaseDiligence {
  id: string;
  company_id: string;
  judicial_case_id: string;
  type: DiligenceType;
  description: string | null;
  scheduled_at: string | null;
  done_at: string | null;
  status: DiligenceStatus;
  property_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Um item do histórico do processo (andamento ou diligência). */
export interface CaseHistoryItem {
  kind: 'proceeding' | 'diligence';
  id: string;
  occurredAt: string;
  title: string;
  description: string;
  statusLabel: string;
}

/** Contato mínimo para os seletores de partes e advogados. */
export interface CaseContact {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

/** Corretor/perito para o seletor de perito designado. */
export interface CaseExpert {
  id: string;
  creci: string;
  creci_state: string;
  full_name: string;
}

/** Imóvel mínimo para o seletor da diligência. */
export interface CaseProperty {
  id: string;
  code: string;
  title: string;
}

/** Rótulos em espanhol para a interface. */
export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  active: 'Ativo',
  suspended: 'Suspenso',
  archived: 'Arquivado',
  closed: 'Fechado',
  cancelled: 'Cancelado',
};

export const CASE_ROLE_LABELS: Record<CaseRole, string> = {
  plaintiff: 'Autor',
  defendant: 'Réu',
  expert: 'Perito',
  assistant: 'Assistente técnico',
  other: 'Outro',
};

export const QUESTION_STATUS_LABELS: Record<QuestionStatus, string> = {
  pending: 'Pendente',
  answered: 'Respondido',
  cancelled: 'Cancelado',
};

export const PROCEEDING_TYPE_LABELS: Record<ProceedingType, string> = {
  hearing: 'Audiência',
  filing: 'Protocolo',
  decision: 'Decisão',
  deadline: 'Prazo',
  expert_report: 'Laudo pericial',
  other: 'Outro',
};

export const DILIGENCE_STATUS_LABELS: Record<DiligenceStatus, string> = {
  scheduled: 'Agendada',
  done: 'Realizada',
  cancelled: 'Cancelada',
  pending: 'Pendente',
};

export const DILIGENCE_TYPE_LABELS: Record<DiligenceType, string> = {
  inspection: 'Inspeção',
  measurement: 'Medição',
  photo: 'Fotos',
  interview: 'Entrevista',
  document_collection: 'Coleta de documentos',
  other: 'Outra',
};

export const FINANCIAL_STATUS_LABELS: Record<FinancialStatus, string> = {
  pending: 'Pendente',
  paid: 'Pago',
  partially_paid: 'Parcialmente pago',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
};

export const LAUDO_STATUS_LABELS: Record<LaudoStatus, string> = {
  draft: 'Rascunho',
  under_review: 'Em revisão',
  approved: 'Aprovado',
  delivered: 'Entregue',
};

/**
 * Transições de status permitidas para um processo.
 * Sem exclusão física: arquivar e cancelar são status finais.
 */
export const CASE_STATUS_TRANSITIONS: Record<CaseStatus, CaseStatus[]> = {
  active: ['suspended', 'closed', 'archived', 'cancelled'],
  suspended: ['active', 'closed', 'archived', 'cancelled'],
  closed: ['archived'],
  archived: [],
  cancelled: [],
};

/** Transições do laudo (sempre com revisão humana explícita). */
export const LAUDO_STATUS_TRANSITIONS: Record<LaudoStatus, LaudoStatus[]> = {
  draft: ['under_review', 'approved'],
  under_review: ['draft', 'approved'],
  // Um laudo aprovado pode voltar a revisão se é preciso corrigi-lo;
  // voltar a aprová-lo exige uma nova confirmação explícita.
  approved: ['under_review', 'delivered'],
  delivered: [],
};
