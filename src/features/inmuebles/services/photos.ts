import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { PropertyMedia } from '../types';

/**
 * Fotos del inmueble (Etapa 4).
 *
 * Bucket de Storage: `property-photos` (privado; las URLs se firman por
 * acceso). El bucket debe crearse en el proyecto de Supabase antes de
 * subir fotos reales — todavía no existe proyecto de Supabase (ver
 * STAGE_LOG, bloqueos externos) — por eso la subida degrada con gracia:
 *
 * - Si Supabase no está configurado o la subida a Storage falla, el
 *   metadato se guarda igualmente en `property_media` con
 *   `storage_path = "pendiente/<nombre-del-archivo>"`. La galería muestra
 *   ese registro como "foto pendiente de subir" y no inventa una URL.
 *   La foto debe volver a subirse cuando Storage esté disponible.
 * - Si la subida funciona, `storage_path` es la ruta real
 *   `<company_id>/properties/<property_id>/<archivo>` y la galería pide
 *   una URL firmada.
 *
 * En la base solo se guarda la ruta, nunca el binario (modelo §1.1).
 */

export const PROPERTY_PHOTOS_BUCKET = 'property-photos';

/** Prefijo de las rutas cuyo archivo aún no está en Storage. */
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

/** URL firmada de corta duración para ver una foto (null si no hay archivo). */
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
  /** false cuando el archivo no llegó a Storage (ver encabezado). */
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
    // Degradación con gracia: `uploaded` sigue en false y se guarda
    // el metadato con ruta pendiente (ver el insert de abajo).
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

/** Marca una foto como portada (y quita la marca de las demás). */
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
  // Borra el archivo de Storage solo si llegó a subirse.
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
