import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Almacenamiento de los PDF de contrato en Supabase Storage (Etapa 6).
 *
 * Bucket privado: `contract-documents`. El bucket debe crearse en el
 * proyecto de Supabase antes de subir PDFs reales — todavía no existe
 * proyecto de Supabase (ver STAGE_LOG, bloqueos externos) — por eso la
 * subida degrada con gracia, con el mismo patrón que las fotos de
 * inmuebles (services/photos.ts de la Etapa 4):
 *
 * - Si Supabase no está configurado o la subida a Storage falla, la
 *   generación NO falla: se devuelve `uploaded: false` y la ruta
 *   `pendiente/<archivo>`. El contrato y su versión se guardan igual,
 *   y el PDF se regenera bajo demanda desde los datos guardados
 *   (services/generate.ts + descarga local) hasta que Storage esté
 *   disponible. Nunca se inventa una URL.
 * - Si la subida funciona, la ruta es
 *   `<company_id>/contracts/<contract_id>/v<version>-<archivo>` y la
 *   descarga pide una URL firmada de corta duración.
 *
 * En la base solo se guarda la ruta, nunca el binario (modelo §1.1).
 */

export const CONTRACT_DOCUMENTS_BUCKET = 'contract-documents';

/** Prefijo de las rutas cuyo archivo aún no está en Storage. */
export const PENDING_CONTRACT_PREFIX = 'pendiente/';

export function isPendingContractPdf(storagePath: string | null | undefined): boolean {
  return Boolean(storagePath?.startsWith(PENDING_CONTRACT_PREFIX));
}

export interface UploadContractPdfResult {
  /** Ruta guardada en `contracts.pdf_storage_path` / `contract_versions.pdf_storage_path`. */
  storagePath: string;
  /** false cuando el archivo no llegó a Storage (ver encabezado). */
  uploaded: boolean;
}

/** Sube el PDF de una versión del contrato; degrada con gracia si Storage falla. */
export async function uploadContractPdf(
  companyId: string,
  contractId: string,
  versionNumber: number,
  pdfBytes: Uint8Array,
  fileName = 'contrato.pdf',
): Promise<UploadContractPdfResult> {
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/contracts/${contractId}/v${versionNumber}-${Date.now()}-${safeName}`;

  let uploaded = false;
  try {
    const supabase = requireSupabase();
    const { error } = await supabase.storage
      .from(CONTRACT_DOCUMENTS_BUCKET)
      .upload(storagePath, pdfBytes, { contentType: 'application/pdf', upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradación con gracia: `uploaded` sigue en false y se guarda
    // la ruta pendiente (ver el llamador).
  }

  return {
    storagePath: uploaded ? storagePath : `${PENDING_CONTRACT_PREFIX}${safeName}`,
    uploaded,
  };
}

/** URL firmada de corta duración para descargar un PDF (null si no hay archivo). */
export async function getContractPdfSignedUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath || isPendingContractPdf(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(CONTRACT_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}
