/**
 * Tipos del módulo de pericias judiciales (Etapa 11).
 *
 * Espejan las columnas de `judicial_cases`, `case_questions`,
 * `case_proceedings` y `case_diligences` (migración 011, modelo §13).
 * Las extensiones documentadas en la migración 011 son:
 * `laudo_status` / `laudo_approved_by` / `laudo_approved_at` /
 * `laudo_draft` (en judicial_cases) y `deadline_resolved_at` /
 * `deadline_resolved_by` (en case_proceedings).
 *
 * REGLAS DE ORO DE ESTE MÓDULO:
 * - Un expediente judicial NUNCA se mezcla con las evaluaciones
 *   comerciales (valuations, Etapa 10): son tablas distintas y este
 *   módulo solo consulta `judicial_cases`.
 * - El laudo es SIEMPRE un borrador hasta que el perito lo revisa y lo
 *   aprueba en la aplicación. La plataforma NUNCA redacta conclusiones
 *   técnicas por sí misma: el cuerpo del laudo se compone solo de las
 *   secciones que el perito escribe (`laudo_draft`) y de los datos del
 *   expediente.
 * - Los honorarios (fees_value / fees_status) son solo los valores que
 *   el usuario introduce; nunca se inventan ni se calculan por defecto.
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

/** Secciones del laudo redactadas por el perito (columna `laudo_draft`, jsonb). */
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

/** Un ítem del historial del expediente (andamiento o diligencia). */
export interface CaseHistoryItem {
  kind: 'proceeding' | 'diligence';
  id: string;
  occurredAt: string;
  title: string;
  description: string;
  statusLabel: string;
}

/** Contacto mínimo para los selectores de partes y abogados. */
export interface CaseContact {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

/** Corretor/perito para el selector de perito designado. */
export interface CaseExpert {
  id: string;
  creci: string;
  creci_state: string;
  full_name: string;
}

/** Inmueble mínimo para el selector de la diligencia. */
export interface CaseProperty {
  id: string;
  code: string;
  title: string;
}

/** Etiquetas en español para la interfaz. */
export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  active: 'Activo',
  suspended: 'Suspendido',
  archived: 'Archivado',
  closed: 'Cerrado',
  cancelled: 'Cancelado',
};

export const CASE_ROLE_LABELS: Record<CaseRole, string> = {
  plaintiff: 'Demandante',
  defendant: 'Demandado',
  expert: 'Perito',
  assistant: 'Asistente técnico',
  other: 'Otro',
};

export const QUESTION_STATUS_LABELS: Record<QuestionStatus, string> = {
  pending: 'Pendiente',
  answered: 'Respondido',
  cancelled: 'Cancelado',
};

export const PROCEEDING_TYPE_LABELS: Record<ProceedingType, string> = {
  hearing: 'Audiencia',
  filing: 'Protocolo',
  decision: 'Decisión',
  deadline: 'Plazo',
  expert_report: 'Laudo / informe pericial',
  other: 'Otro',
};

export const DILIGENCE_STATUS_LABELS: Record<DiligenceStatus, string> = {
  scheduled: 'Agendada',
  done: 'Realizada',
  cancelled: 'Cancelada',
  pending: 'Pendiente',
};

export const DILIGENCE_TYPE_LABELS: Record<DiligenceType, string> = {
  inspection: 'Inspección',
  measurement: 'Medición',
  photo: 'Fotos',
  interview: 'Entrevista',
  document_collection: 'Recolección de documentos',
  other: 'Otra',
};

export const FINANCIAL_STATUS_LABELS: Record<FinancialStatus, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  partially_paid: 'Pagado parcialmente',
  overdue: 'Vencido',
  cancelled: 'Cancelado',
};

export const LAUDO_STATUS_LABELS: Record<LaudoStatus, string> = {
  draft: 'Borrador',
  under_review: 'En revisión',
  approved: 'Aprobado',
  delivered: 'Entregado',
};

/**
 * Transiciones de estado permitidas para un expediente.
 * Sin borrado físico: archivar y cancelar son estados finales.
 */
export const CASE_STATUS_TRANSITIONS: Record<CaseStatus, CaseStatus[]> = {
  active: ['suspended', 'closed', 'archived', 'cancelled'],
  suspended: ['active', 'closed', 'archived', 'cancelled'],
  closed: ['archived'],
  archived: [],
  cancelled: [],
};

/** Transiciones del laudo (siempre con revisión humana explícita). */
export const LAUDO_STATUS_TRANSITIONS: Record<LaudoStatus, LaudoStatus[]> = {
  draft: ['under_review', 'approved'],
  under_review: ['draft', 'approved'],
  // Un laudo aprobado puede volver a revisión si hay que corregirlo;
  // volver a aprobarlo exige una nueva confirmación explícita.
  approved: ['under_review', 'delivered'],
  delivered: [],
};
