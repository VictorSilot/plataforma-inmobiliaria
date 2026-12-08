import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Documentos de reparaciones (Etapa 9): presupuestos y comprobantes.
 *
 * Bucket de Storage: `repair-documents` (privado; las URLs se firman
 * por acceso). El bucket debe crearse en el proyecto de Supabase antes
 * de subir archivos reales — todavía no existe proyecto de Supabase
 * (ver STAGE_LOG, bloqueos externos) — por eso la subida degrada con
 * gracia, con el mismo patrón que las fotos de la Etapa 4
 * (inmuebles/services/photos.ts):
 *
 * - Si Supabase no está configurado o la subida a Storage falla, el
 *   metadato se guarda igualmente con `storage_path =
 *   "pendiente/<nombre-del-archivo>"`. La ficha muestra ese registro
 *   como "documento pendiente de subir" y no inventa una URL. El
 *   archivo debe volver a subirse cuando Storage esté disponible.
 * - Si la subida funciona, `storage_path` es la ruta real
 *   `<company_id>/reparaciones/<repair_project_id>/<archivo>` y la
 *   ficha pide una URL firmada.
 *
 * En la base solo se guarda la ruta, nunca el binario (modelo §1.1).
 */

export const REPAIR_DOCUMENTS_BUCKET = 'repair-documents';

/** Prefijo de las rutas cuyo archivo aún no está en Storage. */
export const PENDING_DOCUMENT_PREFIX = 'pendiente/';

export function isPendingDocument(storagePath: string | null | undefined): boolean {
  return Boolean(storagePath?.startsWith(PENDING_DOCUMENT_PREFIX));
}

export interface UploadRepairDocumentResult {
  /** Ruta a guardar en document_storage_path / receipt_storage_path. */
  storagePath: string;
  /** false cuando el archivo no llegó a Storage (ver encabezado). */
  uploaded: boolean;
}

/**
 * Sube un presupuesto o comprobante a Storage. Nunca lanza por un
 * fallo de Storage: degrada a la ruta pendiente y el llamador guarda
 * el metadato igualmente.
 */
export async function uploadRepairDocument(
  companyId: string,
  repairProjectId: string,
  file: File,
): Promise<UploadRepairDocumentResult> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/reparaciones/${repairProjectId}/${Date.now()}-${safeName}`;

  let uploaded = false;
  try {
    const { error } = await supabase.storage
      .from(REPAIR_DOCUMENTS_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradación con gracia: `uploaded` sigue en false y se guarda
    // la ruta pendiente (ver el llamador).
  }

  return {
    storagePath: uploaded ? storagePath : `${PENDING_DOCUMENT_PREFIX}${safeName}`,
    uploaded,
  };
}

/** URL firmada de corta duración para ver un documento (null si no hay archivo). */
export async function getRepairDocumentSignedUrl(
  storagePath: string | null | undefined,
): Promise<string | null> {
  if (!storagePath || isPendingDocument(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(REPAIR_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}

/** Quién aprobó un gasto: nombre del perfil, o null si no se encuentra. */
export async function getProfileDisplayName(
  profileId: string | null | undefined,
): Promise<string | null> {
  if (!profileId) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data as { full_name: string } | null)?.full_name ?? null;
}
