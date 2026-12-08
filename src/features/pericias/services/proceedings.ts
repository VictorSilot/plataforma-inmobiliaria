import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  CaseDiligence,
  CaseHistoryItem,
  CaseProceeding,
  ProceedingType,
} from '../types';
import { DILIGENCE_STATUS_LABELS, PROCEEDING_TYPE_LABELS } from '../types';

/**
 * Servicio de andamientos y plazos procesales (Etapa 11, modelo §13.3)
 * e historial del expediente (andamientos + diligencias).
 *
 * CALENDARIO PROCESAL: los plazos son andamientos con `deadline_at`.
 * Se listan ordenados por fecha de vencimiento (la más próxima
 * primero). Un plazo está VENCIDO cuando su fecha ya pasó y nadie lo
 * marcó como atendido (`deadline_resolved_at` es nulo). La etiqueta es
 * texto ("Vencido" / "Próximo" / "Atendido"), nunca solo color.
 */

export interface AddCaseProceedingInput {
  type: ProceedingType;
  description: string;
  occurred_at: string;
  deadline_at?: string | null;
  document_storage_path?: string | null;
}

/** Un plazo del calendario: andamiento con fecha de vencimiento. */
export interface CaseDeadline extends CaseProceeding {
  /** true si la fecha ya pasó y el plazo no se marcó como atendido. */
  isOverdue: boolean;
  /** Etiqueta de texto para la interfaz: "Vencido" | "Próximo" | "Atendido". */
  deadlineLabel: string;
}

/**
 * ¿Está vencido este plazo? Regla pura (probada en
 * tests/features/pericias/deadlines.test.ts): vencido = fecha pasada
 * y sin marca de atendido. `now` se puede inyectar en pruebas.
 */
export function isDeadlineOverdue(
  proceeding: Pick<CaseProceeding, 'deadline_at' | 'deadline_resolved_at'>,
  now: Date = new Date(),
): boolean {
  if (!proceeding.deadline_at) return false;
  if (proceeding.deadline_resolved_at) return false;
  return new Date(proceeding.deadline_at).getTime() < now.getTime();
}

/** Ordena plazos por fecha de vencimiento (la más próxima primero). */
export function sortDeadlinesByDueDate<T extends { deadline_at: string | null }>(
  deadlines: T[],
): T[] {
  return [...deadlines].sort((a, b) => {
    const aTime = a.deadline_at ? new Date(a.deadline_at).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.deadline_at ? new Date(b.deadline_at).getTime() : Number.POSITIVE_INFINITY;
    return aTime - bTime;
  });
}

/** Anota un andamiento con su estado de plazo (vencido / próximo / atendido). */
export function toCaseDeadline(
  proceeding: CaseProceeding,
  now: Date = new Date(),
): CaseDeadline {
  const isOverdue = isDeadlineOverdue(proceeding, now);
  const deadlineLabel = proceeding.deadline_resolved_at
    ? 'Atendido'
    : isOverdue
      ? 'Vencido'
      : 'Próximo';
  return { ...proceeding, isOverdue, deadlineLabel };
}

/** Andamientos del expediente, del más reciente al más antiguo. */
export async function listCaseProceedings(
  companyId: string,
  caseId: string,
): Promise<CaseProceeding[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_proceedings')
    .select('*')
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .order('occurred_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CaseProceeding[];
}

/**
 * Plazos de UN expediente, ordenados por fecha de vencimiento.
 * Solo andamientos con `deadline_at`; los vencidos quedan marcados.
 */
export async function listCaseDeadlines(
  companyId: string,
  caseId: string,
  now: Date = new Date(),
): Promise<CaseDeadline[]> {
  const proceedings = await listCaseProceedings(companyId, caseId);
  const withDeadline = proceedings.filter((p) => p.deadline_at);
  return sortDeadlinesByDueDate(withDeadline).map((p) => toCaseDeadline(p, now));
}

/**
 * Todos los plazos de la empresa (calendario procesal), ordenados por
 * fecha de vencimiento. Incluye el número de proceso para identificar
 * cada plazo sin abrir el expediente.
 */
export async function listAllDeadlines(
  companyId: string,
  now: Date = new Date(),
): Promise<Array<CaseDeadline & { case_number: string }>> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_proceedings')
    .select('*, judicial_cases!inner(case_number)')
    .eq('company_id', companyId)
    .not('deadline_at', 'is', null)
    .order('deadline_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as Array<
    CaseProceeding & { judicial_cases: { case_number: string } | null }
  >;
  return rows
    .filter((row) => row.judicial_cases)
    .map((row) => ({
      ...toCaseDeadline(row, now),
      case_number: (row.judicial_cases as { case_number: string }).case_number,
    }));
}

/** Registra un andamiento en el expediente (con plazo y/o documento, si los hay). */
export async function addCaseProceeding(
  companyId: string,
  caseId: string,
  input: AddCaseProceedingInput,
  userId: string | null,
): Promise<CaseProceeding> {
  if (input.type === 'deadline' && !input.deadline_at) {
    throw new Error('Un plazo necesita su fecha de vencimiento.');
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_proceedings')
    .insert({
      company_id: companyId,
      judicial_case_id: caseId,
      type: input.type,
      description: input.description.trim(),
      occurred_at: input.occurred_at,
      deadline_at: input.deadline_at ?? null,
      document_storage_path: input.document_storage_path ?? null,
      created_by: userId,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseProceeding;
}

/** Marca un plazo como atendido (se cumplió; deja de figurar como vencido). */
export async function resolveDeadline(
  companyId: string,
  caseId: string,
  proceedingId: string,
  userId: string | null,
): Promise<CaseProceeding> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_proceedings')
    .update({
      deadline_resolved_at: new Date().toISOString(),
      deadline_resolved_by: userId,
    })
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', proceedingId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseProceeding;
}

/**
 * Historial del expediente: andamientos + diligencias en una sola
 * línea de tiempo cronológica (la más reciente primero). Registrar una
 * diligencia la deja visible aquí junto a los andamientos.
 *
 * Función pura sobre las filas ya leídas: se prueba sin base de datos
 * en tests/features/pericias/diligences.test.ts.
 */
export function buildCaseHistory(
  proceedings: CaseProceeding[],
  diligences: CaseDiligence[],
): CaseHistoryItem[] {
  const items: CaseHistoryItem[] = [
    ...proceedings.map((p) => ({
      kind: 'proceeding' as const,
      id: p.id,
      occurredAt: p.occurred_at,
      title: PROCEEDING_TYPE_LABELS[p.type],
      description: p.description,
      statusLabel: p.deadline_at
        ? p.deadline_resolved_at
          ? 'Plazo atendido'
          : isDeadlineOverdue(p)
            ? 'Plazo vencido'
            : 'Plazo próximo'
        : '',
    })),
    ...diligences.map((d) => ({
      kind: 'diligence' as const,
      id: d.id,
      occurredAt: d.done_at ?? d.scheduled_at ?? d.created_at,
      title: `Diligencia: ${DILIGENCE_STATUS_LABELS[d.status].toLowerCase()}`,
      description: d.description ?? '',
      statusLabel: DILIGENCE_STATUS_LABELS[d.status],
    })),
  ];
  return items.sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );
}
