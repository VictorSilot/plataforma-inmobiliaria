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
 * Serviço de andamentos e prazos processuais (Etapa 11, modelo §13.3)
 * e histórico do processo (andamentos + diligências).
 *
 * CALENDÁRIO PROCESSUAL: os prazos são andamentos com `deadline_at`.
 * São listagens ordenados por data de vencimento (a mais próxima
 * primeiro). Um prazo está VENCIDO quando sua data já passou e ninguém o
 * marcou como atendido (`deadline_resolved_at` é nulo). A rótulo é
 * texto ("Vencido" / "Próximo" / "Atendido"), nunca apenas cor.
 */

export interface AddCaseProceedingInput {
  type: ProceedingType;
  description: string;
  occurred_at: string;
  deadline_at?: string | null;
  document_storage_path?: string | null;
}

/** Um prazo do calendário: andamento com data de vencimento. */
export interface CaseDeadline extends CaseProceeding {
  /** true se a data já passou e o prazo não se marcou como atendido. */
  isOverdue: boolean;
  /** Rótulo de texto para a interface: "Vencido" | "Próximo" | "Atendido". */
  deadlineLabel: string;
}

/**
 * Está vencido este prazo? Regra pura (testada em
 * tests/features/pericias/deadlines.test.ts): vencido = data passada
 * e sem marca de atendido. `now` pode ser injetado em testes.
 */
export function isDeadlineOverdue(
  proceeding: Pick<CaseProceeding, 'deadline_at' | 'deadline_resolved_at'>,
  now: Date = new Date(),
): boolean {
  if (!proceeding.deadline_at) return false;
  if (proceeding.deadline_resolved_at) return false;
  return new Date(proceeding.deadline_at).getTime() < now.getTime();
}

/** Ordena prazos por data de vencimento (a mais próxima primeiro). */
export function sortDeadlinesByDueDate<T extends { deadline_at: string | null }>(
  deadlines: T[],
): T[] {
  return [...deadlines].sort((a, b) => {
    const aTime = a.deadline_at ? new Date(a.deadline_at).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.deadline_at ? new Date(b.deadline_at).getTime() : Number.POSITIVE_INFINITY;
    return aTime - bTime;
  });
}

/** Anota um andamento com seu status de prazo (vencido / próximo / atendido). */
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

/** Andamentos do processo, do mais recente ao mais antigo. */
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
 * Prazos de UM processo, ordenados por data de vencimento.
 * Apenas andamentos com `deadline_at`; os vencidos ficam marcados.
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
 * Todos os prazos da empresa (calendário processual), ordenados por
 * data de vencimento. Inclui o número de processo para identificar
 * cada prazo sem abrir o processo.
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

/** Registra um andamento no processo (com prazo e/ou documento, se houver). */
export async function addCaseProceeding(
  companyId: string,
  caseId: string,
  input: AddCaseProceedingInput,
  userId: string | null,
): Promise<CaseProceeding> {
  if (input.type === 'deadline' && !input.deadline_at) {
    throw new Error('Um prazo precisa da sua data de vencimento.');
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

/** Marca um prazo como atendido (se cumpriu; deixa de figurar como vencido). */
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
 * Histórico do processo: andamentos + diligências em uma sozinha
 * linha de tempo cronológica (a mais recente primeiro). Registrar uma
 * diligência a deixa visível aqui junto aos andamentos.
 *
 * Função pura sobre as linhas já lidas: é testada sem banco de dados
 * em tests/features/pericias/diligences.test.ts.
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
          ? 'Prazo atendido'
          : isDeadlineOverdue(p)
            ? 'Prazo vencido'
            : 'Prazo próximo'
        : '',
    })),
    ...diligences.map((d) => ({
      kind: 'diligence' as const,
      id: d.id,
      occurredAt: d.done_at ?? d.scheduled_at ?? d.created_at,
      title: `Diligência: ${DILIGENCE_STATUS_LABELS[d.status].toLowerCase()}`,
      description: d.description ?? '',
      statusLabel: DILIGENCE_STATUS_LABELS[d.status],
    })),
  ];
  return items.sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );
}
