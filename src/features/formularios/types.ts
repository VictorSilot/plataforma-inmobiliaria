/**
 * Tipos del módulo de formularios públicos (Etapa 16).
 *
 * Los nombres y columnas coinciden con docs/modelo-de-datos.md §16 y con
 * db/migrations/016_formularios_publicos.sql (public_forms,
 * form_submissions, form_documents). Las divergencias respecto a §2
 * (form_type `valuation_request`, submission_status con los estados del
 * flujo del prompt original) están documentadas en el encabezado de la
 * migración 016.
 *
 * REGLA DE DECISIÓN — NINGUNA decisión sobre una persona es automática:
 * no existe ningún código en este módulo que ponga `approved` o
 * `rejected` sin que un usuario autenticado lo haga explícitamente en
 * la página de revisión (recordDecision). La marca de "documentos que
 * faltan" (missingDocuments) es determinista — campo de tipo file
 * obligatorio sin documento adjunto — y solo informa: no aprueba, no
 * rechaza y no bloquea nada por sí sola. SIN criterios
 * discriminatorios: el esquema no guarda ni evalúa ningún atributo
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

/** Un campo de la definición de un formulario (public_forms.fields_schema). */
export interface FormFieldDefinition {
  /** Clave estable (slug); es la clave de la respuesta en payload. */
  key: string;
  /** Etiqueta que ve el cliente. */
  label: string;
  type: FormFieldType;
  required: boolean;
  /** Opciones cuando type = 'select'. */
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
  /** Respuestas del formulario (la estructura varía por formulario). */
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
  /** Clave del campo file del formulario (p. ej. 'proof_of_income'). */
  document_type: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  created_at: string;
  updated_at: string;
}

/** Envío con su formulario (página de revisión). */
export interface SubmissionDetail {
  submission: FormSubmission;
  form: PublicForm;
  documents: FormDocument[];
}

/** Fila del listado de envíos (con título del formulario y nº de documentos). */
export interface SubmissionListItem {
  submission: FormSubmission;
  form_title: string;
  form_type: FormType;
  documents_count: number;
}

export const FORM_TYPE_LABELS: Record<FormType, string> = {
  rental_candidate: 'Candidato a alquiler',
  buyer: 'Comprador',
  owner: 'Propietario',
  capture: 'Captación',
  valuation_request: 'Solicitud de tasación',
};

export const FORM_STATUS_LABELS: Record<FormStatus, string> = {
  open: 'Abierto',
  submitted: 'Enviado',
  under_review: 'En revisión',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  expired: 'Caducado',
};

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: 'Pendiente',
  received: 'Recibido',
  in_review: 'En revisión',
  incomplete_docs: 'Documentos incompletos',
  approved: 'Aprobado',
  rejected: 'Rechazado',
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
  email: 'Correo',
  phone: 'Teléfono',
  date: 'Fecha',
  number: 'Número',
  select: 'Lista',
  file: 'Archivo',
};

/** Estados que no son una decisión: el equipo puede mover el envío entre ellos. */
export const TRIAGE_STATUSES: SubmissionStatus[] = [
  'pending',
  'received',
  'in_review',
  'incomplete_docs',
  'cancelled',
];

/** Solo estos tipos de formulario pueden generar un contacto en el CRM al aprobarse. */
export const CONTACT_CREATING_FORM_TYPES: FormType[] = ['rental_candidate', 'buyer'];

/**
 * Campos de tipo file obligatorios del formulario que NO tienen ningún
 * documento adjunto en el envío. Marca determinista e informativa:
 * no aprueba ni rechaza nada; la revisión la hace siempre una persona.
 */
export function missingDocuments(
  form: PublicForm,
  documents: FormDocument[],
): FormFieldDefinition[] {
  const attached = new Set(documents.map((d) => d.document_type));
  return form.fields_schema.filter((f) => f.type === 'file' && f.required && !attached.has(f.key));
}

/**
 * Datos de contacto que se pueden extraer del payload de un envío
 * (nombre, correo, teléfono), buscando las claves habituales. Devuelve
 * null cuando el envío no trae un nombre usable: sin nombre no se
 * puede crear el contacto.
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
  const fullName = findString(['full_name', 'name', 'nombre', 'nombre_completo']);
  if (!fullName) return null;
  return {
    fullName,
    email: findString(['email', 'correo', 'e_mail']),
    phone: findString(['phone', 'telefono', 'telefone', 'whatsapp']),
  };
}

/** Etiqueta de un campo del formulario (para mostrar las respuestas). */
export function fieldLabel(form: PublicForm, key: string): string {
  return form.fields_schema.find((f) => f.key === key)?.label ?? key;
}

/** Valor de una respuesta como texto para mostrarlo en la revisión. */
export function payloadValueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}
