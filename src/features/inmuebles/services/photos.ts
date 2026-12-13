import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { PropertyMedia } from '../types';

/**
 * Fotos do imóvel (Etapa 4).
 *
 * Bucket do Storage: `property-photos` (privado; as URLs são assinadas por
 * acesso). O bucket deve ser criado no projeto do Supabase antes de
 * enviar fotos reais — ainda não existe projeto do Supabase (ver
 * STAGE_LOG, bloqueios externos) — por isso o upload degrada com graça:
 *
 * - Se o Supabase não estiver configurado ou o upload ao Storage falhar, o
 *   metadado é salvo mesmo assim em `property_media` com
 *   `storage_path = "pendiente/<nome-do-arquivo>"`. A galeria exibe
 *   esse registro como "foto pendente de envio" e não inventa uma URL.
 *   A foto deve ser enviada novamente quando o Storage estiver disponível.
 * - Se o upload funcionar, `storage_path` é o caminho real
 *   `<company_id>/properties/<property_id>/<arquivo>` e a galeria pede
 *   uma URL assinada.
 *
 * No banco só é salvo o caminho, nunca o binário (modelo §1.1).
 */

export const PROPERTY_PHOTOS_BUCKET = 'property-photos';

/** Prefixo dos caminhos cujo arquivo ainda não está no Storage. */
export const PENDING_PHOTO_PREFIX = 'pendiente/';

export function isPendingPhoto(media: PropertyMedia): boolean {
  return media.storage_path.startsWith(PENDING_PHOTO_PREFIX);
}

export async function listPropertyMedia(
  companyId: string,
  propertyId: string,
): Promise<PropertyMedia[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('property_media')
    .select('*')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as PropertyMedia[];
}

/** URL assinada de curta duração para ver uma foto (null se não houver arquivo). */
export async function getPhotoSignedUrl(media: PropertyMedia): Promise<string | null> {
  if (isPendingPhoto(media)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(PROPERTY_PHOTOS_BUCKET)
    .createSignedUrl(media.storage_path, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}

export interface UploadPhotoResult {
  media: PropertyMedia;
  /** false quando o arquivo não chegou ao Storage (ver cabeçalho). */
  uploaded: boolean;
}

export async function uploadPhoto(
  companyId: string,
  propertyId: string,
  file: File,
  options: { caption?: string; sortOrder?: number } = {},
): Promise<UploadPhotoResult> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/properties/${propertyId}/${Date.now()}-${safeName}`;

  let uploaded = false;
  try {
    const { error } = await supabase.storage
      .from(PROPERTY_PHOTOS_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradação com graça: `uploaded` continua false e o metadado é salvo
    // com caminho pendente (ver o insert abaixo).
  }

  const { data, error: insertError } = await supabase
    .from('property_media')
    .insert({
      company_id: companyId,
      property_id: propertyId,
      media_type: 'photo',
      storage_path: uploaded ? storagePath : `${PENDING_PHOTO_PREFIX}${safeName}`,
      file_name: file.name,
      mime_type: file.type || null,
      sort_order: options.sortOrder ?? 0,
      is_cover: false,
      caption: options.caption?.trim() || null,
    })
    .select()
    .single();
  if (insertError) throw new Error(errorMessage(insertError));
  return { media: data as PropertyMedia, uploaded };
}

/** Marca uma foto como capa (e remove a marca das demais). */
export async function setCoverPhoto(
  companyId: string,
  propertyId: string,
  mediaId: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error: clearError } = await supabase
    .from('property_media')
    .update({ is_cover: false })
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .eq('is_cover', true);
  if (clearError) throw new Error(errorMessage(clearError));
  const { error } = await supabase
    .from('property_media')
    .update({ is_cover: true })
    .eq('company_id', companyId)
    .eq('id', mediaId);
  if (error) throw new Error(errorMessage(error));
}

export async function deletePhoto(companyId: string, media: PropertyMedia): Promise<void> {
  const supabase = requireSupabase();
  // Apaga o arquivo do Storage apenas se ele chegou a ser enviado.
  if (!isPendingPhoto(media)) {
    await supabase.storage.from(PROPERTY_PHOTOS_BUCKET).remove([media.storage_path]);
  }
  const { error } = await supabase
    .from('property_media')
    .delete()
    .eq('company_id', companyId)
    .eq('id', media.id);
  if (error) throw new Error(errorMessage(error));
}
