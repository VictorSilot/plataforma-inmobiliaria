import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CaseDiligence, DiligenceType } from '../types';

/**
 * Serviço de diligências (Etapa 11, modelo §13.4).
 *
 * Uma diligência é o trabalho de campo da perícia (inspeção,
 * medição, fotos, entrevista, coleta de documentos). Ao
 * registrá-la fica no histórico do processo junto aos
 * andamentos (ver services/proceedings.ts, buildCaseHistory).
 */

export interface AddCaseDiligenceInput {
  type: DiligenceType;
  description?: string | null;
  scheduled_at?: string | null;
  property_id?: string | null;
}

/** Diligências do processo, da mais próxima à mais antiga. */
export async function listCaseDiligences(
  companyId: string,
  caseId: string,
): Promise<CaseDiligence[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_diligences')
    .select('*')
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .order('scheduled_at', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CaseDiligence[];
}

/** Uma diligência do processo, ou null. */
export async function getCaseDiligence(
  companyId: string,
  caseId: string,
  diligenceId: string,
): Promise<CaseDiligence | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_diligences')
    .select('*')
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', diligenceId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as CaseDiligence | null;
}

/** Registra uma diligência (agendada por padrão). */
export async function addCaseDiligence(
  companyId: string,
  caseId: string,
  input: AddCaseDiligenceInput,
): Promise<CaseDiligence> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_diligences')
    .insert({
      company_id: companyId,
      judicial_case_id: caseId,
      type: input.type,
      description: input.description?.trim() || null,
      scheduled_at: input.scheduled_at ?? null,
      status: 'scheduled',
      property_id: input.property_id ?? null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseDiligence;
}

/** Marca uma diligência como realizada (com data e hora de realização). */
export async function completeDiligence(
  companyId: string,
  caseId: string,
  diligenceId: string,
): Promise<CaseDiligence> {
  const supabase = requireSupabase();
  const current = await getCaseDiligence(companyId, caseId, diligenceId);
  if (!current) throw new Error('Diligência não encontrada.');
  if (current.status === 'done') {
    throw new Error('A diligência já está marcada como realizada.');
  }
  if (current.status === 'cancelled') {
    throw new Error('Não é possível concluir uma diligência cancelada.');
  }
  const { data, error } = await supabase
    .from('case_diligences')
    .update({ status: 'done', done_at: new Date().toISOString() })
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', diligenceId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseDiligence;
}

/** Cancela uma diligência agendada ou pendente. */
export async function cancelDiligence(
  companyId: string,
  caseId: string,
  diligenceId: string,
): Promise<CaseDiligence> {
  const supabase = requireSupabase();
  const current = await getCaseDiligence(companyId, caseId, diligenceId);
  if (!current) throw new Error('Diligência não encontrada.');
  if (current.status === 'done') {
    throw new Error('Não é possível cancelar uma diligência já realizada.');
  }
  const { data, error } = await supabase
    .from('case_diligences')
    .update({ status: 'cancelled' })
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', diligenceId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseDiligence;
}
