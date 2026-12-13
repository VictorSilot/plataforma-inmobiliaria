/**
 * Tipos de visitas (Etapa 5).
 *
 * Coincidem com a tabela public.visits da migração 005 e com o
 * modelo de dados §7.1. O status inicial é 'scheduled' (agendada):
 * o modelo não define um status 'requested'.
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
  no_show: 'Não compareceu',
  rescheduled: 'Reagendada',
};

export const VISIT_OUTCOME_LABELS: Record<VisitOutcome, string> = {
  interested: 'Interessado',
  not_interested: 'Sem interesse (descartado)',
  proposal: 'Quer proposta',
  undecided: 'Indeciso',
  no_answer: 'Sem resposta',
};

export const VISIT_INTEREST_LABELS: Record<VisitInterestLevel, string> = {
  low: 'Baixo',
  medium: 'Médio',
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

/** Visita com os dados de imóvel, cliente e corretor resolvidos. */
export interface VisitWithRelations extends Visit {
  property_code: string;
  property_title: string;
  property_address: string;
  client_name: string;
  client_phone: string | null;
  broker_name: string;
  broker_creci: string;
}

/** Opções dos seletores do formulário de visita. */
export interface VisitOptions {
  properties: Array<{ id: string; code: string; title: string; status: string }>;
  clients: Array<{ id: string; full_name: string; phone: string | null }>;
  brokers: Array<{ id: string; full_name: string; creci: string; creci_state: string }>;
}
