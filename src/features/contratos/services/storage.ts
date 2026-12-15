import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';

/**
 * Armazenamento dos PDFs de contrato no Supabase Storage (Etapa 6).
 *
 * Bucket privado: `contract-documents`. O bucket deve ser criado no
 * projeto do Supabase antes de enviar PDFs reais — ainda não existe
 * projeto do Supabase (ver STAGE_LOG, bloqueios externos) — por isso o
 * envio degrada com elegância, com o mesmo padrão das fotos de
 * imóveis (services/photos.ts da Etapa 4):
 *
 * - Se o Supabase não estiver configurado ou o envio ao Storage falhar, a
 *   geração NÃO falha: retorna-se `uploaded: false` e o caminho
 *   `pendiente/<arquivo>`. O contrato e sua versão são guardados mesmo assim,
 *   e o PDF é regenerado sob demanda a partir dos dados guardados
 *   (services/generate.ts + download local) até que o Storage esteja
 *   disponível. Nunca se inventa uma URL.
 * - Se o envio funcionar, o caminho é
 *   `<company_id>/contracts/<contract_id>/v<version>-<arquivo>` e o
 *   download pede uma URL assinada de curta duração.
 *
 * No banco só se guarda o caminho, nunca o binário (modelo §1.1).
 */

export const CONTRACT_DOCUMENTS_BUCKET = 'contract-documents';

/** Prefixo dos caminhos cujo arquivo ainda não está no Storage. */
export const PENDING_CONTRACT_PREFIX = 'pendiente/';

export function isPendingContractPdf(storagePath: string | null | undefined): boolean {
  return Boolean(storagePath?.startsWith(PENDING_CONTRACT_PREFIX));
}

export interface UploadContractPdfResult {
  /** Caminho guardado em `contracts.pdf_storage_path` / `contract_versions.pdf_storage_path`. */
  storagePath: string;
  /** false quando o arquivo não chegou ao Storage (ver cabeçalho). */
  uploaded: boolean;
}

/** Envia o PDF de uma versão do contrato; degrada com elegância se o Storage falhar. */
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
    // Degradação com elegância: `uploaded` continua false e guarda-se
    // o caminho pendente (ver o chamador).
  }

  return {
    storagePath: uploaded ? storagePath : `${PENDING_CONTRACT_PREFIX}${safeName}`,
    uploaded,
  };
}

/** URL assinada de curta duração para baixar um PDF (null se não houver arquivo). */
export async function getContractPdfSignedUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath || isPendingContractPdf(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(CONTRACT_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}


/** Envia o PDF já assinado externamente (gov.br); mesma degradação elegante. */
export async function uploadSignedContractPdf(
  companyId: string,
  contractId: string,
  file: File,
): Promise<UploadContractPdfResult> {
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_') || 'contrato-assinado.pdf';
  const storagePath = `${companyId}/contracts/${contractId}/assinado-${Date.now()}-${safeName}`;
  let uploaded = false;
  try {
    const supabase = requireSupabase();
    const { error } = await supabase.storage
      .from(CONTRACT_DOCUMENTS_BUCKET)
      .upload(storagePath, file, { contentType: 'application/pdf', upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradação com elegância, como no PDF gerado.
  }
  return {
    storagePath: uploaded ? storagePath : `${PENDING_CONTRACT_PREFIX}${safeName}`,
    uploaded,
  };
}
