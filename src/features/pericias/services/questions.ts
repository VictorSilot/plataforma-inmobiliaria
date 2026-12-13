import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CaseQuestion, CaseRole } from '../types';

/**
 * Serviço de quesitos (Etapa 11, modelo §13.2).
 *
 * Os quesitos os formulam as partes, o perito ou o assistente
 * técnico. A RESPOSTA apenas a escreve o perito: a plataforma não
 * redige respostas nem conclusões por ela mesma.
 */

export interface AddCaseQuestionInput {
  asked_by: CaseRole;
  question_text: string;
}

/** Quesitos do processo, na ordem em que se registraram. */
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

/** Um quesito do processo, ou null. */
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

/** Adiciona um quesito pendente ao processo. */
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
 * Responde um quesito pendente com o texto que escreve o perito.
 * A resposta fica registrada tal qual; não se gera nem se conclui.
 */
export async function answerCaseQuestion(
  companyId: string,
  caseId: string,
  questionId: string,
  answerText: string,
): Promise<CaseQuestion> {
  const supabase = requireSupabase();
  const current = await getCaseQuestion(companyId, caseId, questionId);
  if (!current) throw new Error('Quesito não encontrado.');
  if (current.status !== 'pending') {
    throw new Error(`Só é possível responder um quesito pendente (status atual: "${current.status}").`);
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

/** Cancela um quesito pendente. */
export async function cancelCaseQuestion(
  companyId: string,
  caseId: string,
  questionId: string,
): Promise<CaseQuestion> {
  const supabase = requireSupabase();
  const current = await getCaseQuestion(companyId, caseId, questionId);
  if (!current) throw new Error('Quesito não encontrado.');
  if (current.status !== 'pending') {
    throw new Error(`Só é possível cancelar um quesito pendente (status atual: "${current.status}").`);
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
