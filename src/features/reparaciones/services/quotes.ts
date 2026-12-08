import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { uploadRepairDocument } from './documents';
import type { RepairQuote, QuoteStatus } from '../types';
import type { RepairQuoteFormValues } from '../validation';

/**
 * Servicio de presupuestos (Etapa 9).
 *
 * El documento del presupuesto (PDF o foto) se sube al bucket
 * `repair-documents`. Si Storage no está disponible, la subida degrada
 * con gracia a "pendiente/<archivo>" (ver services/documents.ts) y el
 * presupuesto se guarda igualmente con esa ruta.
 *
 * Cuando se crea el primer presupuesto de un proyecto pendiente, el
 * proyecto pasa a 'quoted' (presupuestada). Aprobar un presupuesto es
 * la aceptación del proveedor elegido; la aprobación del GASTO es
 * otra acción (services/repairs.ts: approveRepair) y es la que
 * registra quién aprobó, cuándo y el monto aprobado.
 */

/** Presupuestos de un proyecto, del más reciente al más antiguo. */
export async function listRepairQuotes(
  companyId: string,
  repairProjectId: string,
): Promise<RepairQuote[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_quotes')
    .select('*')
    .eq('company_id', companyId)
    .eq('repair_project_id', repairProjectId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RepairQuote[];
}

/**
 * Crea un presupuesto. Si se adjunta un archivo, se sube a Storage
 * (con degradación a "pendiente/..." si falla). Devuelve el
 * presupuesto creado y si el documento llegó a Storage.
 */
export async function createRepairQuote(
  companyId: string,
  repairProjectId: string,
  input: RepairQuoteFormValues,
  documentFile?: File | null,
): Promise<{ quote: RepairQuote; documentUploaded: boolean }> {
  const supabase = requireSupabase();

  let documentStoragePath: string | null = null;
  let documentUploaded = false;
  if (documentFile) {
    const upload = await uploadRepairDocument(companyId, repairProjectId, documentFile);
    documentStoragePath = upload.storagePath;
    documentUploaded = upload.uploaded;
  }

  const { data, error } = await supabase
    .from('repair_quotes')
    .insert({
      company_id: companyId,
      repair_project_id: repairProjectId,
      supplier_id: input.supplier_id || null,
      value: input.value,
      valid_until: input.valid_until || null,
      document_storage_path: documentStoragePath,
      status: 'pending',
      notes: input.notes?.trim() || null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));

  // El proyecto pasa a "presupuestada" al recibir su primer presupuesto.
  const { data: project, error: projectError } = await supabase
    .from('repair_projects')
    .select('id, status')
    .eq('company_id', companyId)
    .eq('id', repairProjectId)
    .maybeSingle();
  if (projectError) throw new Error(errorMessage(projectError));
  if (project && (project as { status: string }).status === 'planned') {
    const { error: statusError } = await supabase
      .from('repair_projects')
      .update({ status: 'quoted' })
      .eq('company_id', companyId)
      .eq('id', repairProjectId);
    if (statusError) throw new Error(errorMessage(statusError));
  }

  return { quote: data as RepairQuote, documentUploaded };
}

/**
 * Cambia el estado de un presupuesto (pendiente → aprobado, rechazado
 * o vencido). Solo un presupuesto pendiente puede cambiar de estado.
 */
export async function setRepairQuoteStatus(
  companyId: string,
  quoteId: string,
  status: QuoteStatus,
): Promise<RepairQuote> {
  const supabase = requireSupabase();
  const { data: current, error: readError } = await supabase
    .from('repair_quotes')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', quoteId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Presupuesto no encontrado o no pertenece a tu empresa.');
  if ((current as RepairQuote).status !== 'pending') {
    throw new Error('Solo se puede cambiar el estado de un presupuesto pendiente.');
  }

  const { data, error } = await supabase
    .from('repair_quotes')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', quoteId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RepairQuote;
}
