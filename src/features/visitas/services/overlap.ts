/**
 * Regla de solapamiento de agenda (Etapa 5).
 *
 * Dos visitas del MISMO corredor en el MISMO horario muestran una
 * ADVERTENCIA clara, no un bloqueo: la decisión de la Etapa 5 (ver la
 * ficha en docs/plan-de-ejecucion.md) es avisar, no impedir. Por eso
 * esta lógica es pura y se usa tanto en el formulario como en las
 * pruebas: devuelve las visitas en conflicto para mostrarlas.
 *
 * - Dos intervalos se solapan si se cruzan; que una termine justo
 *   cuando empieza la otra NO es solapamiento (el corredor puede ir de
 *   una visita a la siguiente).
 * - Las visitas canceladas y las marcadas como "no asistió" no ocupan
 *   la agenda: no generan advertencia.
 * - La duración prevista por defecto es 60 minutos (la que usa el
 *   formulario cuando no se informa otra).
 */

export const DEFAULT_VISIT_DURATION_MINUTES = 60;

export interface VisitSlot {
  id?: string;
  broker_id: string;
  scheduled_at: string;
  /** Duración en minutos; null usa la duración por defecto (60). */
  duration_minutes: number | null;
  status: string;
}

/** Visita que se quiere agendar (no necesita estado: aún no existe). */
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
 * Visitas existentes que se solapan con la visita candidata (mismo
 * corredor, mismo horario). Excluye la propia visita (al editar) y las
 * que no bloquean la agenda (canceladas, no asistió).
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
