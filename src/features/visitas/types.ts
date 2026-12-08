/**
 * Tipos de visitas (Etapa 5).
 *
 * Coinciden con la tabla public.visits de la migración 005 y con el
 * modelo de datos §7.1. El estado inicial es 'scheduled' (agendada):
 * el modelo no define un estado 'requested'.
 */

export type VisitStatus =
  | 'scheduled'
  | 'confirmed'
  | 'done'
  | 'cancelled'
  | 'no_show'
  | 'rescheduled';

export type VisitOutcome = 'interested' | 'not_interested' | 'proposal' | 'undecided' | 'no_answer';

export type VisitInterestLevel = 'low' | 'medium' | 'high';

export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  done: 'Realizada',
  cancelled: 'Cancelada',
  no_show: 'No asistió',
  rescheduled: 'Reagendada',
};

export const VISIT_OUTCOME_LABELS: Record<VisitOutcome, string> = {
  interested: 'Interesado',
  not_interested: 'Sin interés (descartado)',
  proposal: 'Quiere propuesta',
  undecided: 'Indeciso',
  no_answer: 'Sin respuesta',
};

export const VISIT_INTEREST_LABELS: Record<VisitInterestLevel, string> = {
  low: 'Bajo',
  medium: 'Medio',
  high: 'Alto',
};

export interface Visit {
  id: string;
  company_id: string;
  property_id: string;
  client_id: string;
  broker_id: string;
  scheduled_at: string;
  duration_minutes: number | null;
  status: VisitStatus;
  outcome: VisitOutcome | null;
  interest_level: VisitInterestLevel | null;
  proposal_value: number | null;
  feedback: string | null;
  next_action: string | null;
  next_action_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Visita con los datos de inmueble, cliente y corredor resueltos. */
export interface VisitWithRelations extends Visit {
  property_code: string;
  property_title: string;
  property_address: string;
  client_name: string;
  client_phone: string | null;
  broker_name: string;
  broker_creci: string;
}

/** Opciones de los desplegables del formulario de visita. */
export interface VisitOptions {
  properties: Array<{ id: string; code: string; title: string; status: string }>;
  clients: Array<{ id: string; full_name: string; phone: string | null }>;
  brokers: Array<{ id: string; full_name: string; creci: string; creci_state: string }>;
}
