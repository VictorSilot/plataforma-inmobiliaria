import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Documentos do processo judicial (Etapa 11).
 *
 * Bucket do Storage: `case-documents` (privado; as URLs se assinam
 * por acesso). O bucket deve ser criado no projeto de Supabase antes
 * de enviar arquivos reais — ainda não existe projeto de Supabase
 * (ver STAGE_LOG, bloqueos externos) — por isso o envio degrada com
 * graça, com o mesmo padrão que as fotos da Etapa 4
 * (inmuebles/services/photos.ts) e os documentos da Etapa 9:
 *
 * - Se Supabase não está configurado ou o envio ao Storage falha, o
 *   metadado se guarda igualmente com `storage_path =
 *   "pendiente/<nombre-del-archivo>"`. A ficha mostra esse registro
 *   como "documento pendente de envio" e não inventa uma URL. O
 *   arquivo deve ser enviado novamente quando Storage esteja disponível.
 * - Se o envio funciona, `storage_path` é o caminho real
 *   `<company_id>/pericias/<judicial_case_id>/<arquivo>` e a ficha
 *   pede uma URL assinada.
 *
 * No banco só se guarda o caminho, nunca o binário (modelo §1.1).
 * A caminho se guarda em `case_proceedings.document_storage_path` (o
 * documento do processo) ou em `judicial_cases.report_storage_path`
 * (o PDF do laudo).
 */

export const CASE_DOCUMENTS_BUCKET = 'case-documents';

/** Prefixo de os caminhos cujo arquivo ainda não está no Storage. */
export const PENDING_DOCUMENT_PREFIX = 'pendiente/';

export function isPendingDocument(storagePath: string | null | undefined): boolean {
  return Boolean(storagePath?.startsWith(PENDING_DOCUMENT_PREFIX));
}

export interface UploadCaseDocumentResult {
  /** Caminho a guardar em document_storage_path / report_storage_path. */
  storagePath: string;
  /** false quando o arquivo não chegou ao Storage (ver cabeçalho). */
  uploaded: boolean;
}

/**
 * Envia um documento do processo ao Storage. Nunca lança por um falha
 * do Storage: degrada a o caminho pendente e o chamador guarda o
 * metadado igualmente.
 */
export async function uploadCaseDocument(
  companyId: string,
  caseId: string,
  file: File,
): Promise<UploadCaseDocumentResult> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/pericias/${caseId}/${Date.now()}-${safeName}`;

  let uploaded = false;
  try {
    const { error } = await supabase.storage
      .from(CASE_DOCUMENTS_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradação com graça: `uploaded` segue em false e se guarda
    // o caminho pendente (ver o chamador).
  }

  return {
    storagePath: uploaded ? storagePath : `${PENDING_DOCUMENT_PREFIX}${safeName}`,
    uploaded,
  };
}

/** URL assinada de curta duração para ver um documento (null se não há arquivo). */
export async function getCaseDocumentSignedUrl(
  storagePath: string | null | undefined,
): Promise<string | null> {
  if (!storagePath || isPendingDocument(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(CASE_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}
