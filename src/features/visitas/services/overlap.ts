/**
 * Regra de sobreposição de agenda (Etapa 5).
 *
 * Duas visitas do MESMO corretor no MESMO horário mostram um
 * AVISO claro, não um bloqueio: a decisão da Etapa 5 (ver a
 * ficha em docs/plan-de-ejecucion.md) é avisar, não impedir. Por isso
 * esta lógica é pura e é usada tanto no formulário quanto nos
 * testes: devolve as visitas em conflito para exibi-las.
 *
 * - Dois intervalos se sobrepõem se se cruzarem; uma terminar bem
 *   quando a outra começa NÃO é sobreposição (o corretor pode ir de
 *   uma visita para a seguinte).
 * - As visitas canceladas e as marcadas como "não compareceu" não ocupam
 *   a agenda: não geram aviso.
 * - A duração prevista padrão é 60 minutos (a usada pelo
 *   formulário quando outra não é informada).
 */

export const DEFAULT_VISIT_DURATION_MINUTES = 60;

export interface VisitSlot {
  id?: string;
  broker_id: string;
  scheduled_at: string;
  /** Duração em minutos; null usa a duração padrão (60). */
  duration_minutes: number | null;
  status: string;
}

/** Visita que se quer agendar (não precisa de status: ainda não existe). */
export interface VisitCandidate {
  id?: string;
  broker_id: string;
  scheduled_at: string;
  duration_minutes: number | null;
}

const NON_BLOCKING_STATUSES = new Set(['cancelled', 'no_show']);

export function visitEndAt(scheduledAt: string, durationMinutes: number | null): Date {
  const start = new Date(scheduledAt);
  const duration = durationMinutes && durationMinutes > 0 ? durationMinutes : DEFAULT_VISIT_DURATION_MINUTES;
  return new Date(start.getTime() + duration * 60_000);
}

function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Visitas existentes que se sobrepõem à visita candidata (mesmo
 * corretor, mesmo horário). Exclui a própria visita (ao editar) e as
 * que não bloqueiam a agenda (canceladas, não compareceu).
 */
export function findOverlappingVisits(
  candidate: VisitCandidate,
  existing: VisitSlot[],
): VisitSlot[] {
  const candidateStart = new Date(candidate.scheduled_at);
  const candidateEnd = visitEndAt(candidate.scheduled_at, candidate.duration_minutes);
  return existing.filter((visit) => {
    if (visit.broker_id !== candidate.broker_id) return false;
    if (candidate.id && visit.id === candidate.id) return false;
    if (NON_BLOCKING_STATUSES.has(visit.status)) return false;
    const start = new Date(visit.scheduled_at);
    const end = visitEndAt(visit.scheduled_at, visit.duration_minutes);
    return intervalsOverlap(candidateStart, candidateEnd, start, end);
  });
}
