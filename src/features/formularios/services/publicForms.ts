import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { PublicForm } from '../types';
import {
  buildPayloadSchema,
  coercePayloadValues,
  requiredFileFieldsMissing,
} from './schemas';

/**
 * Servicio público de formularios (Etapa 16).
 *
 * Lo consume un visitante SIN sesión, con la clave anónima (rol `anon`).
 * La seguridad pública tiene dos capas (ver db/migrations/016_formularios_publicos.sql):
 *
 *   1. FILAS (RLS en la migración): `anon` solo lee formularios
 *      activos/abiertos/sin caducar, y solo INSERTA envíos (con
 *      status = 'received') y documentos sobre esos formularios.
 *   2. COLUMNAS (aquí): este servicio selecciona SOLO las columnas de
 *      la lista blanca PUBLIC_FORM_COLUMNS. NUNCA se hace `select('*')`
 *      desde la página pública. La lista blanca excluye siempre:
 *      contact_id (destinatario interno), created_by y cualquier dato
 *      de otros envíos.
 *
 * `anon` NO puede leer envíos ni documentos: este servicio nunca hace
 * SELECT sobre form_submissions ni form_documents, y el id del envío
 * se genera en el cliente (mismo patrón que el lead del portal en la
 * Etapa 13: un `.select('id')` tras el insert exigiría SELECT, que
 * `anon` no tiene).
 */

// ---------------------------------------------------------------------------
// Lista blanca de columnas públicas (ver encabezado del archivo)
// ---------------------------------------------------------------------------

export const PUBLIC_FORM_COLUMNS =
  'id, company_id, type, title, description, secure_token, property_id, expires_at, status, is_active, fields_schema, created_at, updated_at';

/** Ruta pública de un formulario por su token. */
export function publicFormPath(token: string): string {
  return `/formularios/${token}`;
}

/** ¿El formulario está vigente para el público (activo, abierto, sin caducar)? */
export function isPublicFormAvailable(form: PublicForm, now: Date = new Date()): boolean {
  if (!form.is_active) return false;
  if (form.status !== 'open') return false;
  if (form.expires_at && new Date(form.expires_at).getTime() <= now.getTime()) return false;
  return true;
}

/**
 * Un formulario público por su token seguro, o null si no existe, no
 * está activo/abierto o caducó. No revela cuál de los motivos aplica:
 * la página pública muestra el mismo "no disponible" en todos.
 */
export async function getPublicFormByToken(token: string): Promise<PublicForm | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('public_forms')
    .select(PUBLIC_FORM_COLUMNS)
    .eq('secure_token', token)
    .eq('is_active', true)
    .eq('status', 'open')
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  const form = data as PublicForm | null;
  if (!form) return null;
  if (!isPublicFormAvailable(form)) return null;
  return form;
}

/** Archivo adjuntado por el visitante en un campo file del formulario. */
export interface PublicFormFileInput {
  /** Clave del campo file (document_type en form_documents). */
  fieldKey: string;
  fileName: string;
  mimeType: string;
}

/** Ruta prevista en Storage para un documento de un envío. */
export function formDocumentStoragePath(
  companyId: string,
  submissionId: string,
  fileName: string,
): string {
  const safeName = fileName.replace(/[\\/]+/g, '_');
  return `${companyId}/formularios/${submissionId}/${safeName}`;
}

export interface SubmitPublicFormResult {
  submissionId: string;
}

/**
 * Envía un formulario público. El envío queda con status `received`
 * (nunca con otro estado: es el estado inicial del flujo). Valida las
 * respuestas contra la definición de campos del formulario y exige
 * los archivos obligatorios antes de insertar nada.
 *
 * DOCUMENTOS: la metadata del archivo (tipo, nombre, ruta prevista,
 * mime) se registra en form_documents. La subida del binario al
 * bucket `form-documents` es un pendiente abierto (ver migración 016):
 * hasta que el bucket exista, el archivo capturado queda registrado
 * por su metadata y la revisión muestra qué declaró el cliente.
 */
export async function submitPublicForm(
  token: string,
  values: Record<string, string>,
  files: PublicFormFileInput[],
): Promise<SubmitPublicFormResult> {
  const form = await getPublicFormByToken(token);
  if (!form) throw new Error('Este formulario ya no está disponible.');

  // Validación de respuestas: los campos obligatorios bloquean el envío.
  const schema = buildPayloadSchema(form.fields_schema);
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      firstIssue ? `Revisa el formulario: ${firstIssue.message}` : 'Revisa el formulario.',
    );
  }
  const payload = coercePayloadValues(form.fields_schema, parsed.data);

  // Archivos obligatorios: sin el archivo, el envío no se crea.
  const missing = requiredFileFieldsMissing(
    form.fields_schema,
    Object.fromEntries(files.map((f) => [f.fieldKey, true])),
  );
  if (missing.length > 0) {
    throw new Error(`Falta adjuntar: ${missing.map((f) => f.label).join(', ')}.`);
  }

  const supabase = requireSupabase();

  // Id generado en el cliente (ver encabezado: `anon` no tiene SELECT
  // sobre form_submissions y un `.select('id')` fallaría).
  const submissionId = crypto.randomUUID();
  const { error: submissionError } = await supabase.from('form_submissions').insert({
    id: submissionId,
    company_id: form.company_id,
    public_form_id: form.id,
    contact_id: null,
    payload,
    status: 'received',
  });
  if (submissionError) throw new Error(errorMessage(submissionError));

  for (const file of files) {
    const { error: documentError } = await supabase.from('form_documents').insert({
      company_id: form.company_id,
      form_submission_id: submissionId,
      document_type: file.fieldKey,
      file_name: file.fileName,
      storage_path: formDocumentStoragePath(form.company_id, submissionId, file.fileName),
      mime_type: file.mimeType || null,
    });
    if (documentError) throw new Error(errorMessage(documentError));
  }

  return { submissionId };
}
