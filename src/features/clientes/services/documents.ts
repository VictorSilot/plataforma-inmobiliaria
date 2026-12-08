import { isSupabaseConfigured, requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ContactDocument, DocumentType } from '../types';

/**
 * Servicio de documentos de contacto (Etapa 3).
 *
 * En la base solo se guarda la ruta en Supabase Storage
 * (`storage_path`); el binario nunca va a la base (modelo-de-datos §1.1).
 * Ruta: <company_id>/clientes/<contact_id>/<archivo>.
 *
 * Degradación graceful: si Supabase no está configurado o el bucket
 * `contact-documents` (privado) no existe, la subida falla con un mensaje
 * claro y NO se guarda metadato huérfano; el resto del CRM sigue
 * funcionando. La descarga usa URL firmada de corta duración (1 hora).
 */

export const CONTACT_DOCUMENTS_BUCKET = 'contact-documents';

/** ¿Se puede subir documentos? (Supabase configurado). */
export function canUploadDocuments(): boolean {
  return isSupabaseConfigured;
}

/** Documentos de un contacto, más recientes primero. */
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
 * Sube un archivo a Storage y registra sus metadatos. Si la subida
 * falla (bucket inexistente, sin conexión...), lanza un error legible y
 * no se registra nada.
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
      `No se pudo subir el documento. Revisa que el bucket "${CONTACT_DOCUMENTS_BUCKET}" exista en Supabase y vuelve a intentarlo. (${errorMessage(uploadError)})`,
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
    // El archivo quedó subido pero el metadato no: se intenta limpiar.
    await supabase.storage.from(CONTACT_DOCUMENTS_BUCKET).remove([storagePath]);
    throw new Error(errorMessage(error));
  }
  return data as ContactDocument;
}

/** URL firmada (1 hora) para descargar un documento. */
export async function getDocumentDownloadUrl(storagePath: string): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(CONTACT_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  if (!data?.signedUrl) throw new Error('No se pudo generar el enlace de descarga.');
  return data.signedUrl;
}

/**
 * Elimina un documento: su archivo en Storage y su metadato. Solo para
 * documentos subidos por error o a petición LGPD del titular.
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
