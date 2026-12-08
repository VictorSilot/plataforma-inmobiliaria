import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CaseQuestion, CaseRole } from '../types';

/**
 * Servicio de quesitos (Etapa 11, modelo §13.2).
 *
 * Los quesitos los formulan las partes, el perito o el asistente
 * técnico. La RESPUESTA solo la escribe el perito: la plataforma no
 * redacta respuestas ni conclusiones por sí misma.
 */

export interface AddCaseQuestionInput {
  asked_by: CaseRole;
  question_text: string;
}

/** Quesitos del expediente, en el orden en que se registraron. */
export async function listCaseQuestions(
  companyId: string,
  caseId: string,
): Promise<CaseQuestion[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_questions')
    .select('*')
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CaseQuestion[];
}

/** Un quesito del expediente, o null. */
export async function getCaseQuestion(
  companyId: string,
  caseId: string,
  questionId: string,
): Promise<CaseQuestion | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('case_questions')
    .select('*')
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', questionId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as CaseQuestion | null;
}

/** Añade un quesito pendiente al expediente. */
export async function addCaseQuestion(
  companyId: string,
  caseId: string,
  input: AddCaseQuestionInput,
): Promise<CaseQuestion> {
  const supabase = requireSupabase();
  const existing = await listCaseQuestions(companyId, caseId);
  const { data, error } = await supabase
    .from('case_questions')
    .insert({
      company_id: companyId,
      judicial_case_id: caseId,
      asked_by: input.asked_by,
      question_text: input.question_text.trim(),
      status: 'pending',
      sort_order: existing.length,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseQuestion;
}

/**
 * Responde un quesito pendiente con el texto que escribe el perito.
 * La respuesta queda registrada tal cual; no se genera ni se completa.
 */
export async function answerCaseQuestion(
  companyId: string,
  caseId: string,
  questionId: string,
  answerText: string,
): Promise<CaseQuestion> {
  const supabase = requireSupabase();
  const current = await getCaseQuestion(companyId, caseId, questionId);
  if (!current) throw new Error('Quesito no encontrado.');
  if (current.status !== 'pending') {
    throw new Error(`Solo se puede responder un quesito pendiente (estado actual: "${current.status}").`);
  }
  const { data, error } = await supabase
    .from('case_questions')
    .update({ answer_text: answerText.trim(), status: 'answered' })
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', questionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseQuestion;
}

/** Cancela un quesito pendiente. */
export async function cancelCaseQuestion(
  companyId: string,
  caseId: string,
  questionId: string,
): Promise<CaseQuestion> {
  const supabase = requireSupabase();
  const current = await getCaseQuestion(companyId, caseId, questionId);
  if (!current) throw new Error('Quesito no encontrado.');
  if (current.status !== 'pending') {
    throw new Error(`Solo se puede cancelar un quesito pendiente (estado actual: "${current.status}").`);
  }
  const { data, error } = await supabase
    .from('case_questions')
    .update({ status: 'cancelled' })
    .eq('company_id', companyId)
    .eq('judicial_case_id', caseId)
    .eq('id', questionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as CaseQuestion;
}
