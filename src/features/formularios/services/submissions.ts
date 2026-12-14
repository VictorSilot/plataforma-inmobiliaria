import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { createContact, type CreateContactInput } from '@/features/clientes/services/contacts';
import type { ContactRole } from '@/features/clientes/types';
import type {
  FormDocument,
  FormSubmission,
  FormType,
  PublicForm,
  SubmissionDetail,
  SubmissionListItem,
  SubmissionStatus,
} from '../types';
import {
  CONTACT_CREATING_FORM_TYPES,
  extractContactCandidate,
  TRIAGE_STATUSES,
} from '../types';
import { parseFieldsSchema } from './forms';

/**
 * Serviço de administração de envios (Etapa 16, com sessão).
 *
 * Tudo passa por RLS: as consultas só veem envios da empresa do
 * usuário. `anon` NUNCA lê envios nem documentos: nenhum serviço
 * público toca nessas tabelas.
 *
 * DECISÃO HUMANA (recordDecision): somente um usuário autenticado
 * registra aprovado/rejeitado, com seu id (reviewed_by), a data
 * (reviewed_at) e o motivo (decision_reason). Não existe nenhuma via
 * automática para `approved` ou `rejected` neste módulo: nem
 * trigger, nem função, nem job. A marca de documentos que faltam é
 * informativa (ver types.missingDocuments) e nunca decide nada.
 */

const SUBMISSION_SELECT =
  'id, company_id, public_form_id, contact_id, payload, status, reviewed_by, reviewed_at, decision_reason, created_at, updated_at';

const DOCUMENT_SELECT =
  'id, company_id, form_submission_id, document_type, file_name, storage_path, mime_type, created_at, updated_at';

export interface SubmissionFilters {
  status?: SubmissionStatus | '';
  formId?: string | '';
}

export async function listSubmissions(
  companyId: string,
  filters: SubmissionFilters = {},
): Promise<SubmissionListItem[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('form_submissions')
    .select(SUBMISSION_SELECT)
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.formId) query = query.eq('public_form_id', filters.formId);
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  const submissions = (data ?? []) as FormSubmission[];
  if (submissions.length === 0) return [];

  const formIds = [...new Set(submissions.map((s) => s.public_form_id))];
  const { data: formRows, error: formsError } = await supabase
    .from('public_forms')
    .select('id, type, title')
    .eq('company_id', companyId)
    .in('id', formIds);
  if (formsError) throw new Error(errorMessage(formsError));
  const formById = new Map(
    ((formRows ?? []) as Array<{ id: string; type: FormType; title: string }>).map((f) => [
      f.id,
      f,
    ]),
  );

  const submissionIds = submissions.map((s) => s.id);
  const { data: documentRows, error: documentsError } = await supabase
    .from('form_documents')
    .select('form_submission_id')
    .eq('company_id', companyId)
    .in('form_submission_id', submissionIds);
  if (documentsError) throw new Error(errorMessage(documentsError));
  const documentsCount = new Map<string, number>();
  for (const row of (documentRows ?? []) as Array<{ form_submission_id: string }>) {
    documentsCount.set(
      row.form_submission_id,
      (documentsCount.get(row.form_submission_id) ?? 0) + 1,
    );
  }

  return submissions.map((submission) => {
    const form = formById.get(submission.public_form_id);
    return {
      submission,
      form_title: form?.title ?? 'Formulário excluído',
      form_type: form?.type ?? 'rental_candidate',
      documents_count: documentsCount.get(submission.id) ?? 0,
    };
  });
}

export async function getSubmission(
  companyId: string,
  submissionId: string,
): Promise<SubmissionDetail> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('form_submissions')
    .select(SUBMISSION_SELECT)
    .eq('company_id', companyId)
    .eq('id', submissionId)
    .single();
  if (error) throw new Error(errorMessage(error));
  const submission = data as FormSubmission;

  const { data: formRow, error: formError } = await supabase
    .from('public_forms')
    .select(
      'id, company_id, type, title, description, secure_token, property_id, contact_id, expires_at, status, is_active, fields_schema, created_by, created_at, updated_at',
    )
    .eq('company_id', companyId)
    .eq('id', submission.public_form_id)
    .single();
  if (formError) throw new Error(errorMessage(formError));

  const { data: documentRows, error: documentsError } = await supabase
    .from('form_documents')
    .select(DOCUMENT_SELECT)
    .eq('company_id', companyId)
    .eq('form_submission_id', submissionId)
    .order('created_at', { ascending: true });
  if (documentsError) throw new Error(errorMessage(documentsError));

  return {
    submission,
    form: {
      ...(formRow as PublicForm),
      fields_schema: parseFieldsSchema((formRow as { fields_schema?: unknown }).fields_schema),
    },
    documents: (documentRows ?? []) as FormDocument[],
  };
}

/**
 * Move um envio entre estados de triagem (pendente, recebido, em
 * revisão, documentos incompletos, cancelado). NUNCA aprova nem
 * rejeita: para decidir usa-se recordDecision.
 */
export async function setSubmissionStatus(
  companyId: string,
  submissionId: string,
  status: SubmissionStatus,
): Promise<FormSubmission> {
  if (!TRIAGE_STATUSES.includes(status)) {
    throw new Error(
      'Esse estado é uma decisão: use a revisão com motivo para aprovar ou rejeitar.',
    );
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('form_submissions')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', submissionId)
    .select(SUBMISSION_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FormSubmission;
}

export type SubmissionDecision = 'approved' | 'rejected';

/**
 * Registra a decisão HUMANA sobre um envio: aprovado ou rejeitado,
 * com quem decidiu, quando e por qual motivo. O motivo é
 * obrigatório. Não há nenhuma decisão automática neste módulo.
 */
export async function recordDecision(
  companyId: string,
  submissionId: string,
  userId: string,
  decision: SubmissionDecision,
  reason: string,
): Promise<FormSubmission> {
  if (!reason.trim()) {
    throw new Error('Digite o motivo da decisão.');
  }
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('form_submissions')
    .update({
      status: decision,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
      decision_reason: reason.trim(),
    })
    .eq('company_id', companyId)
    .eq('id', submissionId)
    .select(SUBMISSION_SELECT)
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as FormSubmission;
}

/** Papel no CRM do contato criado a partir de um envio aprovado. */
export function contactRoleForFormType(formType: FormType): ContactRole {
  switch (formType) {
    case 'buyer':
    case 'pre_analise_financiamento':
      return 'buyer';
    case 'capture':
    case 'owner':
    case 'captacao_imoveis':
    case 'valuation_request':
      return 'owner';
    default:
      return 'future_tenant';
  }
}

export interface CreateContactFromSubmissionResult {
  contactId: string;
}

/**
 * Cria o contato no CRM a partir de um envio APROVADO (candidato a
 * aluguel, comprador, captação/proprietário, pré-análise ou
 * avaliação — §30/§35). É uma OFERTA, não uma obrigação:
 * a página de revisão mostra o botão somente após a aprovação e a
 * equipe decide se o usa. Falha se o envio não estiver aprovado, se já
 * tiver um contato vinculado, se o tipo de formulário não for um dos
 * dois previstos ou se o payload não trouxer um nome utilizável.
 */
export async function createContactFromSubmission(
  companyId: string,
  submission: FormSubmission,
  form: PublicForm,
): Promise<CreateContactFromSubmissionResult> {
  if (submission.status !== 'approved') {
    throw new Error('Somente um envio aprovado pode criar um contato no CRM.');
  }
  if (submission.contact_id) {
    throw new Error('Este envio já tem um contato vinculado no CRM.');
  }
  if (!CONTACT_CREATING_FORM_TYPES.includes(form.type)) {
    throw new Error('Este tipo de formulário não cria contatos a partir do envio.');
  }
  const candidate = extractContactCandidate(submission.payload);
  if (!candidate) {
    throw new Error('O envio não traz um nome utilizável para criar o contato.');
  }

  const input: CreateContactInput = {
    type: 'person',
    fullName: candidate.fullName,
    email: candidate.email ?? undefined,
    phone: candidate.phone ?? undefined,
    whatsapp: candidate.phone ?? undefined,
    origin: 'portal',
    status: 'prospect',
    notes: `Criado a partir do formulário público "${form.title}" (envio ${submission.id}).`,
    roles: [contactRoleForFormType(form.type)],
  };
  const contact = await createContact(companyId, input);

  const supabase = requireSupabase();
  const { error } = await supabase
    .from('form_submissions')
    .update({ contact_id: contact.id })
    .eq('company_id', companyId)
    .eq('id', submission.id);
  if (error) throw new Error(errorMessage(error));

  return { contactId: contact.id };
}

/**
 * Envios vinculados a um contato do CRM (ficha do cliente, §35).
 * Somente com sessão e dentro da empresa (RLS). A seção de
 * pré-análise da ficha usa isto para mostrar o histórico do cliente
 * sem tocar o feature de clientes.
 */
export async function listSubmissionsForContact(
  companyId: string,
  contactId: string,
): Promise<SubmissionListItem[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('form_submissions')
    .select(SUBMISSION_SELECT)
    .eq('company_id', companyId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const submissions = (data ?? []) as FormSubmission[];
  if (submissions.length === 0) return [];

  const formIds = [...new Set(submissions.map((sub) => sub.public_form_id))];
  const { data: formRows, error: formsError } = await supabase
    .from('public_forms')
    .select('id, type, title')
    .eq('company_id', companyId)
    .in('id', formIds);
  if (formsError) throw new Error(errorMessage(formsError));
  const formById = new Map(
    ((formRows ?? []) as Array<{ id: string; type: FormType; title: string }>).map((f) => [
      f.id,
      f,
    ]),
  );
  return submissions.map((submission) => {
    const form = formById.get(submission.public_form_id);
    return {
      submission,
      form_title: form?.title ?? 'Formulário excluído',
      form_type: form?.type ?? 'rental_candidate',
      documents_count: 0,
    };
  });
}
