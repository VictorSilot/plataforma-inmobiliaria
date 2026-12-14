import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ProcedureRunStep } from '../content';

/**
 * Favoritos/notas da biblioteca jurídica e expedientes de procedimento.
 *
 * Tabelas (migration 018): legal_bookmarks (company_id, user_id, item_id,
 * note; único por empresa+usuário+item) e procedure_runs (company_id,
 * procedure_id, title, steps jsonb [{label, done}], status).
 *
 * Se o Supabase não estiver configurado (`supabase` null), as funções
 * degradam sem quebrar: leituras devolvem vazio e escritas devolvem null,
 * e a tela mantém o estado local avisando que não está salvando.
 */

export interface LegalBookmark {
  id: string;
  company_id: string;
  user_id: string;
  item_id: string;
  note: string | null;
  created_at: string;
}

export type ProcedureRunStatus = 'em_andamento' | 'concluido' | 'cancelado';

export interface ProcedureRun {
  id: string;
  company_id: string;
  procedure_id: string;
  title: string;
  steps: ProcedureRunStep[];
  status: ProcedureRunStatus;
  created_at: string;
  updated_at: string;
}

export const RUN_STATUS_LABELS: Record<ProcedureRunStatus, string> = {
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

/** true quando dá para persistir (Supabase configurado). */
export function isPersistenceAvailable(): boolean {
  return supabase !== null;
}

export async function listBookmarks(
  companyId: string,
  userId: string,
): Promise<LegalBookmark[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('legal_bookmarks')
    .select('*')
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as LegalBookmark[];
}

/** Cria ou atualiza o favorito/nota de um item (upsert pela chave única). */
export async function upsertBookmark(
  companyId: string,
  userId: string,
  itemId: string,
  note: string | null,
): Promise<LegalBookmark | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('legal_bookmarks')
    .upsert(
      { company_id: companyId, user_id: userId, item_id: itemId, note: note || null },
      { onConflict: 'company_id,user_id,item_id' },
    )
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as LegalBookmark;
}

export async function removeBookmark(
  companyId: string,
  userId: string,
  itemId: string,
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase
    .from('legal_bookmarks')
    .delete()
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .eq('item_id', itemId);
  if (error) throw new Error(errorMessage(error));
  return true;
}

export async function listProcedureRuns(companyId: string): Promise<ProcedureRun[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('procedure_runs')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ProcedureRun[];
}

/** Converte um procedimento/checklist em expediente acompanhável. */
export async function createProcedureRun(
  companyId: string,
  procedureId: string,
  title: string,
  steps: ProcedureRunStep[],
  responsibleId?: string | null,
): Promise<ProcedureRun | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('procedure_runs')
    .insert({
      company_id: companyId,
      procedure_id: procedureId,
      title,
      steps,
      status: 'em_andamento' satisfies ProcedureRunStatus,
      responsible_id: responsibleId ?? null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ProcedureRun;
}

export async function updateProcedureRun(
  runId: string,
  steps: ProcedureRunStep[],
  status: ProcedureRunStatus,
): Promise<ProcedureRun | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('procedure_runs')
    .update({ steps, status })
    .eq('id', runId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ProcedureRun;
}
