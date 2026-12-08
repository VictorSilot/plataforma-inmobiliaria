import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CaseDiligence, DiligenceType } from '../types';

/**
 * Servicio de diligencias (Etapa 11, modelo §13.4).
 *
 * Una diligencia es el trabajo de campo de la pericia (inspección,
 * medición, fotos, entrevista, recolección de documentos). Al
 * registrarla queda en el historial del expediente junto a los
 * andamientos (ver services/proceedings.ts, buildCaseHistory).
 */

export interface AddCaseDiligenceInput {
  type: DiligenceType;
  description?: string | null;
  scheduled_at?: string | null;
  property_id?: string | null;
}

/** Diligencias del expediente, de la más próxima a la más antigua. */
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

/** Una diligencia del expediente, o null. */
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

/** Registra una diligencia (agendada por defecto). */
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

/** Marca una diligencia como realizada (con fecha y hora de realización). */
export async function completeDiligence(
  companyId: string,
  caseId: string,
  diligenceId: string,
): Promise<CaseDiligence> {
  const supabase = requireSupabase();
  const current = await getCaseDiligence(companyId, caseId, diligenceId);
  if (!current) throw new Error('Diligencia no encontrada.');
  if (current.status === 'done') {
    throw new Error('La diligencia ya está marcada como realizada.');
  }
  if (current.status === 'cancelled') {
    throw new Error('No se puede completar una diligencia cancelada.');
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

/** Cancela una diligencia agendada o pendiente. */
export async function cancelDiligence(
  companyId: string,
  caseId: string,
  diligenceId: string,
): Promise<CaseDiligence> {
  const supabase = requireSupabase();
  const current = await getCaseDiligence(companyId, caseId, diligenceId);
  if (!current) throw new Error('Diligencia no encontrada.');
  if (current.status === 'done') {
    throw new Error('No se puede cancelar una diligencia ya realizada.');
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
