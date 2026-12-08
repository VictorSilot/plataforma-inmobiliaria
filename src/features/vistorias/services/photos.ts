import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { InspectionItem } from '../types';

/**
 * Fotos de los ítems de vistoria (Etapa 8).
 *
 * Bucket de Storage: `inspection-photos` (privado; las URLs se firman
 * por acceso). El bucket debe crearse en el proyecto de Supabase antes
 * de subir fotos reales — todavía no existe proyecto de Supabase (ver
 * STAGE_LOG, bloqueos externos) — por eso la subida degrada con gracia,
 * con el mismo patrón de la Etapa 4 (src/features/inmuebles/services/
 * photos.ts):
 *
 * - Si Supabase no está configurado o la subida a Storage falla, la
 *   ruta se guarda igualmente en `inspection_items.photo_storage_paths`
 *   con el valor `pendiente/<nombre-del-archivo>`. La ficha muestra ese
 *   registro como "foto pendiente de subir" y no inventa una URL. La
 *   foto debe volver a subirse cuando Storage esté disponible.
 * - Si la subida funciona, la ruta es
 *   `<company_id>/inspections/<inspection_id>/<archivo>` y la ficha
 *   pide una URL firmada.
 *
 * En la base solo se guarda la ruta, nunca el binario (modelo §1.1).
 */

export const INSPECTION_PHOTOS_BUCKET = 'inspection-photos';

/** Prefijo de las rutas cuyo archivo aún no está en Storage. */
export const PENDING_PHOTO_PREFIX = 'pendiente/';

export function isPendingPhotoPath(storagePath: string): boolean {
  return storagePath.startsWith(PENDING_PHOTO_PREFIX);
}

/** ¿El ítem tiene al menos una foto pendiente de subir? */
export function hasPendingPhotos(item: InspectionItem): boolean {
  return item.photo_storage_paths.some((path) => isPendingPhotoPath(path));
}

export interface UploadItemPhotoResult {
  item: InspectionItem;
  /** false cuando el archivo no llegó a Storage (ver encabezado). */
  uploaded: boolean;
  storagePath: string;
}

/**
 * Sube un archivo a Storage y lo añade a las rutas de fotos del ítem.
 * Si la subida falla, añade la ruta `pendiente/<archivo>` y devuelve
 * uploaded=false (el ítem queda guardado igualmente).
 */
export async function uploadItemPhoto(
  companyId: string,
  item: InspectionItem,
  file: File,
): Promise<UploadItemPhotoResult> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/inspections/${item.inspection_id}/${Date.now()}-${safeName}`;

  let uploaded = false;
  try {
    const { error } = await supabase.storage
      .from(INSPECTION_PHOTOS_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    uploaded = true;
  } catch {
    // Degradación con gracia: `uploaded` sigue en false y se guarda
    // la ruta pendiente en el ítem (ver el update de abajo).
  }

  const finalPath = uploaded ? storagePath : `${PENDING_PHOTO_PREFIX}${safeName}`;
  const { data, error: updateError } = await supabase
    .from('inspection_items')
    .update({ photo_storage_paths: [...item.photo_storage_paths, finalPath] })
    .eq('company_id', companyId)
    .eq('id', item.id)
    .select()
    .single();
  if (updateError) throw new Error(errorMessage(updateError));
  return { item: data as InspectionItem, uploaded, storagePath: finalPath };
}

/**
 * Sube un archivo sin ítem guardado todavía (formulario de creación):
 * devuelve la ruta que debe guardarse con el ítem (real o pendiente).
 * No toca la base de datos.
 */
export async function uploadPhotoForNewItem(
  companyId: string,
  inspectionId: string,
  file: File,
): Promise<{ storagePath: string; uploaded: boolean }> {
  const supabase = requireSupabase();
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const storagePath = `${companyId}/inspections/${inspectionId}/${Date.now()}-${safeName}`;
  try {
    const { error } = await supabase.storage
      .from(INSPECTION_PHOTOS_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw error;
    return { storagePath, uploaded: true };
  } catch {
    return { storagePath: `${PENDING_PHOTO_PREFIX}${safeName}`, uploaded: false };
  }
}

/** URL firmada de corta duración para ver una foto (null si no hay archivo). */
export async function getItemPhotoSignedUrl(storagePath: string): Promise<string | null> {
  if (isPendingPhotoPath(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(INSPECTION_PHOTOS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}
