import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { InspectionItem } from '../types';

/**
 * Fotos dos itens de vistoria (Etapa 8).
 *
 * Bucket de Storage: `inspection-photos` (privado; as URLs são assinadas
 * por acesso). O bucket deve ser criado no projeto de Supabase antes
 * de enviar fotos reais — ainda não existe projeto de Supabase (ver
 * STAGE_LOG, bloqueios externos) — por isso o envio degrada graciosamente,
 * com o mesmo padrão da Etapa 4 (src/features/inmuebles/services/
 * photos.ts):
 *
 * - Se Supabase não está configurado ou o envio ao Storage falha, o
 *   caminho é salvo igualmente em `inspection_items.photo_storage_paths`
 *   com o valor `pendiente/<nome-do-arquivo>`. A ficha mostra esse
 *   registro como "foto pendente de envio" e não inventa uma URL. A
 *   foto deve ser enviada novamente quando Storage esteja disponível.
 * - Se o envio funciona, o caminho é
 *   `<company_id>/inspections/<inspection_id>/<arquivo>` e a ficha
 *   pede uma URL assinada.
 *
 * Na base só é salvo o caminho, nunca o binário (modelo §1.1).
 */

export const INSPECTION_PHOTOS_BUCKET = 'inspection-photos';

/** Prefixo dos caminhos cujo arquivo ainda não está em Storage. */
export const PENDING_PHOTO_PREFIX = 'pendiente/';

export function isPendingPhotoPath(storagePath: string): boolean {
  return storagePath.startsWith(PENDING_PHOTO_PREFIX);
}

/** O item tem ao menos uma foto pendente de envio? */
export function hasPendingPhotos(item: InspectionItem): boolean {
  return item.photo_storage_paths.some((path) => isPendingPhotoPath(path));
}

export interface UploadItemPhotoResult {
  item: InspectionItem;
  /** false quando o arquivo não chegou ao Storage (ver cabeçalho). */
  uploaded: boolean;
  storagePath: string;
}

/**
 * Envia um arquivo ao Storage e o adiciona aos caminhos de fotos do item.
 * Se o envio falha, adiciona o caminho `pendiente/<arquivo>` e retorna
 * uploaded=false (o item fica salvo igualmente).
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
    // Degradação graciosa: `uploaded` continua em false e é salvo
    // o caminho pendente no item (ver o update abaixo).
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
 * Envia um arquivo sem item salvo ainda (formulário de criação):
 * retorna o caminho que deve ser salvo com o item (real ou pendente).
 * Não toca a base de dados.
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

/** URL assinada de curta duração para ver uma foto (null se não há arquivo). */
export async function getItemPhotoSignedUrl(storagePath: string): Promise<string | null> {
  if (isPendingPhotoPath(storagePath)) return null;
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(INSPECTION_PHOTOS_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error) throw new Error(errorMessage(error));
  return data.signedUrl;
}
