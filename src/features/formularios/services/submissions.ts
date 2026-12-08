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
 * Servicio de administración de envíos (Etapa 16, con sesión).
 *
 * Todo pasa por RLS: las consultas solo ven envíos de la empresa del
 * usuario. `anon` NUNCA lee envíos ni documentos: ningún servicio
 * público toca estas tablas.
 *
 * DECISIÓN HUMANA (recordDecision): solo un usuario autenticado
 * registra aprobado/rechazado, con su id (reviewed_by), la fecha
 * (reviewed_at) y el motivo (decision_reason). No existe ninguna vía
 * automática hacia `approved` o `rejected` en este módulo: ni
 * trigger, ni función, ni job. La marca de documentos que faltan es
 * informativa (ver types.missingDocuments) y nunca decide nada.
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
      form_title: form?.title ?? 'Formulario eliminado',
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
 * Mueve un envío entre estados de triaje (pendiente, recibido, en
 * revisión, documentos incompletos, cancelado). NUNCA aprueba ni
 * rechaza: para decidir se usa recordDecision.
 */
export async function setSubmissionStatus(
  companyId: string,
  submissionId: string,
  status: SubmissionStatus,
): Promise<FormSubmission> {
  if (!TRIAGE_STATUSES.includes(status)) {
    throw new Error(
      'Ese estado es una decisión: usa la revisión con motivo para aprobar o rechazar.',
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
 * Registra la decisión HUMANA sobre un envío: aprobado o rechazado,
 * con quién decidió, cuándo y por qué motivo. El motivo es
 * obligatorio. No hay ninguna decisión automática en este módulo.
 */
export async function recordDecision(
  companyId: string,
  submissionId: string,
  userId: string,
  decision: SubmissionDecision,
  reason: string,
): Promise<FormSubmission> {
  if (!reason.trim()) {
    throw new Error('Escribe el motivo de la decisión.');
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

/** Papel en el CRM del contacto creado desde un envío aprobado. */
export function contactRoleForFormType(formType: FormType): ContactRole {
  if (formType === 'buyer') return 'buyer';
  return 'future_tenant';
}

export interface CreateContactFromSubmissionResult {
  contactId: string;
}

/**
 * Crea el contacto en el CRM a partir de un envío APROBADO de tipo
 * candidato a alquiler o comprador. Es una OFERTA, no una obligación:
 * la página de revisión muestra el botón solo tras la aprobación y el
 * equipo decide si lo usa. Falla si el envío no está aprobado, si ya
 * tiene un contacto vinculado, si el tipo de formulario no es de los
 * dos previstos o si el payload no trae un nombre usable.
 */
export async function createContactFromSubmission(
  companyId: string,
  submission: FormSubmission,
  form: PublicForm,
): Promise<CreateContactFromSubmissionResult> {
  if (submission.status !== 'approved') {
    throw new Error('Solo un envío aprobado puede crear un contacto en el CRM.');
  }
  if (submission.contact_id) {
    throw new Error('Este envío ya tiene un contacto vinculado en el CRM.');
  }
  if (!CONTACT_CREATING_FORM_TYPES.includes(form.type)) {
    throw new Error('Este tipo de formulario no crea contactos desde el envío.');
  }
  const candidate = extractContactCandidate(submission.payload);
  if (!candidate) {
    throw new Error('El envío no trae un nombre usable para crear el contacto.');
  }

  const input: CreateContactInput = {
    type: 'person',
    fullName: candidate.fullName,
    email: candidate.email ?? undefined,
    phone: candidate.phone ?? undefined,
    whatsapp: candidate.phone ?? undefined,
    origin: 'portal',
    status: 'prospect',
    notes: `Creado desde el formulario público "${form.title}" (envío ${submission.id}).`,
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
