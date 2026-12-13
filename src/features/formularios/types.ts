/**
 * Tipos do módulo de formulários públicos (Etapa 16).
 *
 * Os nomes e colunas coincidem com docs/modelo-de-datos.md §16 e com
 * db/migrations/016_formularios_publicos.sql (public_forms,
 * form_submissions, form_documents). As divergências em relação ao §2
 * (form_type `valuation_request`, submission_status com os estados do
 * fluxo do prompt original) estão documentadas no cabeçalho da
 * migração 016.
 *
 * REGRA DE DECISÃO — NENHUMA decisão sobre uma pessoa é automática:
 * não existe nenhum código neste módulo que defina `approved` ou
 * `rejected` sem que um usuário autenticado o faça explicitamente na
 * página de revisão (recordDecision). A marca de "documentos que
 * faltam" (missingDocuments) é determinística — campo do tipo file
 * obrigatório sem documento anexado — e apenas informa: não aprova, não
 * rejeita e não bloqueia nada por si só. SEM critérios
 * discriminatórios: o esquema não guarda nem avalia nenhum atributo
 * protegido.
 */

export type FormType =
  | 'rental_candidate'
  | 'buyer'
  | 'owner'
  | 'capture'
  | 'valuation_request';

export type FormStatus = 'open' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'expired';

export type SubmissionStatus =
  | 'pending'
  | 'received'
  | 'in_review'
  | 'incomplete_docs'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export type FormFieldType = 'text' | 'email' | 'phone' | 'date' | 'number' | 'select' | 'file';

/** Um campo da definição de um formulário (public_forms.fields_schema). */
export interface FormFieldDefinition {
  /** Chave estável (slug); é a chave da resposta no payload. */
  key: string;
  /** Rótulo que o cliente vê. */
  label: string;
  type: FormFieldType;
  required: boolean;
  /** Opções quando type = 'select'. */
  options?: string[];
  placeholder?: string;
}

export interface PublicForm {
  id: string;
  company_id: string;
  type: FormType;
  title: string;
  description: string | null;
  secure_token: string;
  property_id: string | null;
  contact_id: string | null;
  expires_at: string | null;
  status: FormStatus;
  is_active: boolean;
  fields_schema: FormFieldDefinition[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FormSubmission {
  id: string;
  company_id: string;
  public_form_id: string;
  contact_id: string | null;
  /** Respostas do formulário (a estrutura varia por formulário). */
  payload: Record<string, unknown>;
  status: SubmissionStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface FormDocument {
  id: string;
  company_id: string;
  form_submission_id: string;
  /** Chave do campo file do formulário (p. ex. 'proof_of_income'). */
  document_type: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  created_at: string;
  updated_at: string;
}

/** Envio com seu formulário (página de revisão). */
export interface SubmissionDetail {
  submission: FormSubmission;
  form: PublicForm;
  documents: FormDocument[];
}

/** Linha da lista de envios (com título do formulário e nº de documentos). */
export interface SubmissionListItem {
  submission: FormSubmission;
  form_title: string;
  form_type: FormType;
  documents_count: number;
}

export const FORM_TYPE_LABELS: Record<FormType, string> = {
  rental_candidate: 'Candidato a aluguel',
  buyer: 'Comprador',
  owner: 'Proprietário',
  capture: 'Captação',
  valuation_request: 'Solicitação de avaliação',
};

export const FORM_STATUS_LABELS: Record<FormStatus, string> = {
  open: 'Aberto',
  submitted: 'Enviado',
  under_review: 'Em revisão',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  expired: 'Expirado',
};

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: 'Pendente',
  received: 'Recibido',
  in_review: 'Em revisão',
  incomplete_docs: 'Documentos incompletos',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  cancelled: 'Cancelado',
};

export const SUBMISSION_STATUS_BADGE: Record<
  SubmissionStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  pending: 'default',
  received: 'info',
  in_review: 'warning',
  incomplete_docs: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'default',
};

export const FORM_FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  text: 'Texto',
  email: 'E-mail',
  phone: 'Telefone',
  date: 'Data',
  number: 'Número',
  select: 'Lista',
  file: 'Arquivo',
};

/** Estados que não são uma decisão: a equipe pode mover o envio entre eles. */
export const TRIAGE_STATUSES: SubmissionStatus[] = [
  'pending',
  'received',
  'in_review',
  'incomplete_docs',
  'cancelled',
];

/** Somente estes tipos de formulário podem gerar um contato no CRM ao serem aprovados. */
export const CONTACT_CREATING_FORM_TYPES: FormType[] = ['rental_candidate', 'buyer'];

/**
 * Campos do tipo file obrigatórios do formulário que NÃO têm nenhum
 * documento anexado no envio. Marca determinística e informativa:
 * não aprova nem rejeita nada; a revisão é sempre feita por uma pessoa.
 */
export function missingDocuments(
  form: PublicForm,
  documents: FormDocument[],
): FormFieldDefinition[] {
  const attached = new Set(documents.map((d) => d.document_type));
  return form.fields_schema.filter((f) => f.type === 'file' && f.required && !attached.has(f.key));
}

/**
 * Dados de contato que podem ser extraídos do payload de um envio
 * (nome, e-mail, telefone), buscando as chaves habituais. Retorna
 * null quando o envio não traz um nome utilizável: sem nome não é
 * possível criar o contato.
 */
export function extractContactCandidate(payload: Record<string, unknown>): {
  fullName: string;
  email: string | null;
  phone: string | null;
} | null {
  const findString = (keys: string[]): string | null => {
    for (const key of keys) {
      const value = payload[key];
      if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    }
    return null;
  };
  const fullName = findString(['full_name', 'name', 'nome', 'nome_completo', 'nombre', 'nombre_completo']);
  if (!fullName) return null;
  return {
    fullName,
    email: findString(['email', 'correo', 'e_mail']),
    phone: findString(['phone', 'telefono', 'telefone', 'whatsapp']),
  };
}

/** Rótulo de um campo do formulário (para mostrar as respostas). */
export function fieldLabel(form: PublicForm, key: string): string {
  return form.fields_schema.find((f) => f.key === key)?.label ?? key;
}

/** Valor de uma resposta como texto para mostrá-lo na revisão. */
export function payloadValueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}
