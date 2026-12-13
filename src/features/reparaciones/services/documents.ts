import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Documentos de reparações (Etapa 9): orçamentos e comprovantes.
 *
 * Bucket de Storage: `repair-documents` (privado; as URLs são assinadas
 * por acesso). O bucket deve ser criado no projeto de Supabase antes
 * de enviar arquivos reais — ainda não existe projeto de Supabase
 * (ver STAGE_LOG, bloqueios externos) — por isso o envio degrada
 * graciosamente, com o mesmo padrão que as fotos da Etapa 4
 * (inmuebles/services/photos.ts):
 *
 * - Se Supabase não está configurado ou o envio ao Storage falha, o
 *   metadado é salvo igualmente com `storage_path =
 *   "pendiente/<nome-do-arquivo>"`. A ficha mostra esse registro
 *   como "documento pendente de envio" e não inventa uma URL. O
 *   arquivo deve ser enviado novamente quando Storage esteja disponível.
 * - Se o envio funciona, `storage_path` é o caminho real
 *   `<company_id>/reparaciones/<repair_project_id>/<arquivo>` e a
 *   ficha pede uma URL assinada.
 *
 * Na base só é salvo o caminho, nunca o binário (modelo §1.1).
 */

export const REPAIR_DOCUMENTS_BUCKET = 'repair-documents';

/** Prefixo dos caminhos cujo arquivo ainda não está em Storage. */
export const PENDING_DOCUMENT_PREFIX = 'pendiente/';

export function isPendingDocument(storagePath: string | null | undefined): boolean {
  return Boolean(storagePath?.startsWith(PENDING_DOCUMENT_PREFIX));
}

export interface UploadRepairDocumentResult {
  /** Caminho a ser salvo em document_storage_path / receipt_storage_path. */
  storagePath: string;
  /** false quando o arquivo não chegou ao Storage (ver cabeçalho). */
  uploaded: boolean;
}

/**
 * Envia um orçamento ou comprovante ao Storage. Nunca lança por uma
 * falha de Storage: degrada para o caminho pendente e o chamador salva
 * o metadado igualmente.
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
    // Degradação graciosa: `uploaded` continua em false e é salvo
    // o caminho pendente (ver o chamador).
  }

  return {
    storagePath: uploaded ? storagePath : `${PENDING_DOCUMENT_PREFIX}${safeName}`,
    uploaded,
  };
}

/** URL assinada de curta duração para ver um documento (null se não há arquivo). */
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

/** Quem aprovou um gasto: nome do perfil, ou null se não for encontrado. */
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
