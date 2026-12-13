import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  CaseStatus,
  FinancialStatus,
  JudicialCase,
  LaudoDraftSections,
} from '../types';
import { CASE_STATUS_TRANSITIONS, LAUDO_STATUS_TRANSITIONS } from '../types';

/**
 * Serviço de processos judiciais (Etapa 11, modelo §13.1).
 *
 * SEPARAÇÃO JUDICIAL / COMERCIAL: este serviço consulta
 * UNICAMENTE a tabela `judicial_cases`. As avaliações comerciais
 * (PTAM) vivem em `valuations` (Etapa 10) e nenhuma listagem deste
 * módulo as toca: um processo judicial nunca aparece em uma listagem
 * de avaliações nem vice-versa (ver tests/features/pericias/cases.test.ts).
 *
 * Status (modelo §2): active → suspended → active; active/suspended →
 * closed → archived; active → archived | cancelled. As transições
 * inválidas se rejeitam antes de tocar o banco (CASE_STATUS_TRANSITIONS).
 *
 * Honorários: fees_value / fees_status são APENAS os valores que o
 * usuário informa. Não há cálculo nem valor padrão.
 */

export interface JudicialCaseFilters {
  status?: CaseStatus | '';
  search?: string;
}

export interface CreateJudicialCaseInput {
  case_number: string;
  court?: string | null;
  vara?: string | null;
  comarca?: string | null;
  plaintiff_id?: string | null;
  defendant_id?: string | null;
  plaintiff_lawyer_id?: string | null;
  defendant_lawyer_id?: string | null;
  expert_id?: string | null;
  appointment_date?: string | null;
  object: string;
  fees_value?: number | null;
  fees_status?: FinancialStatus | null;
}

export type UpdateJudicialCaseInput = Partial<
  Omit<CreateJudicialCaseInput, 'case_number'> & { case_number?: string }
>;

/** Processos da empresa, com busca por número de processo e filtro por status. */
export async function listJudicialCases(
  companyId: string,
  filters: JudicialCaseFilters = {},
): Promise<JudicialCase[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('judicial_cases')
    .select('*')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false });

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '')}%`;
    query = query.or(`case_number.ilike.${pattern}`);
  }
  if (filters.status) query = query.eq('status', filters.status);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as JudicialCase[];
}

/** Um processo da empresa, ou null se não existe / não é da empresa. */
export async function getJudicialCase(
  companyId: string,
  caseId: string,
): Promise<JudicialCase | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', caseId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase | null;
}

/** Cria um processo em status ativo, com o laudo em rascunho. */
export async function createJudicialCase(
  companyId: string,
  input: CreateJudicialCaseInput,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .insert({
      company_id: companyId,
      case_number: input.case_number.trim(),
      court: input.court ?? null,
      vara: input.vara ?? null,
      comarca: input.comarca ?? null,
      plaintiff_id: input.plaintiff_id ?? null,
      defendant_id: input.defendant_id ?? null,
      plaintiff_lawyer_id: input.plaintiff_lawyer_id ?? null,
      defendant_lawyer_id: input.defendant_lawyer_id ?? null,
      expert_id: input.expert_id ?? null,
      appointment_date: input.appointment_date ?? null,
      object: input.object.trim(),
      fees_value: input.fees_value ?? null,
      fees_status: input.fees_status ?? null,
      status: 'active',
      laudo_status: 'draft',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Edita os dados de um processo ativo ou suspenso. */
export async function updateJudicialCase(
  companyId: string,
  caseId: string,
  input: UpdateJudicialCaseInput,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (current.status !== 'active' && current.status !== 'suspended') {
    throw new Error(
      `Só é possível editar os dados de um processo ativo ou suspenso (status atual: "${current.status}").`,
    );
  }
  const patch: Record<string, unknown> = {};
  if (input.case_number !== undefined) patch.case_number = input.case_number.trim();
  if (input.court !== undefined) patch.court = input.court;
  if (input.vara !== undefined) patch.vara = input.vara;
  if (input.comarca !== undefined) patch.comarca = input.comarca;
  if (input.plaintiff_id !== undefined) patch.plaintiff_id = input.plaintiff_id;
  if (input.defendant_id !== undefined) patch.defendant_id = input.defendant_id;
  if (input.plaintiff_lawyer_id !== undefined) patch.plaintiff_lawyer_id = input.plaintiff_lawyer_id;
  if (input.defendant_lawyer_id !== undefined) patch.defendant_lawyer_id = input.defendant_lawyer_id;
  if (input.expert_id !== undefined) patch.expert_id = input.expert_id;
  if (input.appointment_date !== undefined) patch.appointment_date = input.appointment_date;
  if (input.object !== undefined) patch.object = input.object.trim();
  if (input.fees_value !== undefined) patch.fees_value = input.fees_value;
  if (input.fees_status !== undefined) patch.fees_status = input.fees_status;
  const { data, error } = await supabase
    .from('judicial_cases')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Atualiza apenas os honorários (valor e status, tal como informados pelo usuário). */
export async function updateCaseFees(
  companyId: string,
  caseId: string,
  fees: { fees_value?: number | null; fees_status?: FinancialStatus | null },
): Promise<JudicialCase> {
  return updateJudicialCase(companyId, caseId, fees);
}

/** Muda o status do processo segundo as transições permitidas. */
export async function changeCaseStatus(
  companyId: string,
  caseId: string,
  to: CaseStatus,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (!CASE_STATUS_TRANSITIONS[current.status].includes(to)) {
    throw new Error(
      `Não é possível mudar um processo de "${current.status}" a "${to}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ status: to })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Guardàs seções do laudo redigidas pelo perito (rascunho). */
export async function updateLaudoDraft(
  companyId: string,
  caseId: string,
  sections: LaudoDraftSections,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (current.laudo_status === 'approved' || current.laudo_status === 'delivered') {
    throw new Error(
      'O laudo já foi aprovado: para alterá-lo é preciso colocá-lo novamente em revisão.',
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_draft: sections })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/**
 * Aprova o laudo (rascunho ou em revisão → aprovado).
 *
 * EXIGE confirmação explícita: `options.confirmed` deve ser `true`.
 * Sem ela lança um erro e NÃO toca o processo. Registra quem
 * aprovou e quando. Apenas um humano aprova um laudo; a plataforma
 * nunca o aprova por ela mesma.
 */
export async function approveLaudo(
  companyId: string,
  caseId: string,
  userId: string | null,
  options: { confirmed: boolean },
): Promise<JudicialCase> {
  if (!options.confirmed) {
    throw new Error(
      'A aprovação do laudo requer confirmação explícita: um rascunho não é aprovado sem revisão.',
    );
  }
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('approved')) {
    throw new Error(
      `Não é possível aprovar um laudo com status "${current.laudo_status}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({
      laudo_status: 'approved',
      laudo_approved_by: userId,
      laudo_approved_at: new Date().toISOString(),
    })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Marca o laudo como em revisão (rascunho → em revisão, ou aprovado → em revisão). */
export async function markLaudoUnderReview(
  companyId: string,
  caseId: string,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('under_review')) {
    throw new Error(
      `Não é possível colocar em revisão um laudo com status "${current.laudo_status}".`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_status: 'under_review' })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Marca um laudo aprovado como entregue. */
export async function markLaudoDelivered(
  companyId: string,
  caseId: string,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const current = await getJudicialCase(companyId, caseId);
  if (!current) throw new Error('Processo não encontrado.');
  if (!LAUDO_STATUS_TRANSITIONS[current.laudo_status].includes('delivered')) {
    throw new Error(
      `Só é possível entregar um laudo aprovado (status atual: "${current.laudo_status}").`,
    );
  }
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ laudo_status: 'delivered' })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}

/** Registra o caminho do PDF do laudo no Storage (o "pendiente/…" se não foi enviado). */
export async function setCaseReportPath(
  companyId: string,
  caseId: string,
  storagePath: string | null,
): Promise<JudicialCase> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('judicial_cases')
    .update({ report_storage_path: storagePath })
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as JudicialCase;
}
