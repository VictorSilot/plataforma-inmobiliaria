import { isSupabaseConfigured, requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ContactDocument, DocumentType } from '../types';

/**
 * Serviço de documentos do contato (Etapa 3).
 *
 * No banco só é salvo o caminho no Supabase Storage
 * (`storage_path`); o binário nunca vai para o banco (modelo-de-datos §1.1).
 * Caminho: <company_id>/clientes/<contact_id>/<arquivo>.
 *
 * Degradação graciosa: se o Supabase não estiver configurado ou o bucket
 * `contact-documents` (privado) não existir, o upload falha com uma mensagem
 * clara e NÃO é salvo metadado órfão; o restante do CRM continua
 * funcionando. O download usa URL assinada de curta duração (1 hora).
 */

export const CONTACT_DOCUMENTS_BUCKET = 'contact-documents';

/** É possível enviar documentos? (Supabase configurado). */
export function canUploadDocuments(): boolean {
  return isSupabaseConfigured;
}

/** Documentos de um contato, mais recentes primeiro. */
export async function listContactDocuments(
  companyId: string,
  contactId: string,
): Promise<ContactDocument[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contact_documents')
    .select('*')
    .eq('company_id', companyId)
    .eq('contact_id', contactId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactDocument[];
}

/**
 * Envia um arquivo ao Storage e registra seus metadados. Se o upload
 * falhar (bucket inexistente, sem conexão...), lança um erro legível e
 * nada é registrado.
 */
export async function uploadContactDocument(
  companyId: string,
  contactId: string,
  file: File,
  documentType: DocumentType,
): Promise<ContactDocument> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^\w.\-áéíóúÁÉÍÓÚñÑ]+/g, '_');
  const storagePath = `${companyId}/clientes/${contactId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(CONTACT_DOCUMENTS_BUCKET)
    .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
  if (uploadError) {
    throw new Error(
      `Não foi possível enviar o documento. Verifique se o bucket "${CONTACT_DOCUMENTS_BUCKET}" existe no Supabase e tente novamente. (${errorMessage(uploadError)})`,
    );
  }

  const { data, error } = await supabase
    .from('contact_documents')
    .insert({
      company_id: companyId,
      contact_id: contactId,
      document_type: documentType,
      file_name: file.name,
      storage_path: storagePath,
      mime_type: file.type || null,
      file_size_bytes: file.size,
    })
    .select()
    .single();
  if (error) {
    // O arquivo foi enviado, mas o metadado não: tenta-se limpar.
    await supabase.storage.from(CONTACT_DOCUMENTS_BUCKET).remove([storagePath]);
    throw new Error(errorMessage(error));
  }
  return data as ContactDocument;
}

/** URL assinada (1 hora) para baixar um documento. */
export async function getDocumentDownloadUrl(storagePath: string): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(CONTACT_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  if (!data?.signedUrl) throw new Error('Não foi possível gerar o link de download.');
  return data.signedUrl;
}

/**
 * Exclui um documento: seu arquivo no Storage e seu metadado. Apenas para
 * documentos enviados por engano ou a pedido LGPD do titular.
 */
export async function deleteContactDocument(
  companyId: string,
  documentId: string,
  storagePath: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error: storageError } = await supabase.storage
    .from(CONTACT_DOCUMENTS_BUCKET)
    .remove([storagePath]);
  if (storageError) throw new Error(errorMessage(storageError));

  const { error } = await supabase
    .from('contact_documents')
    .delete()
    .eq('company_id', companyId)
    .eq('id', documentId);
  if (error) throw new Error(errorMessage(error));
}
