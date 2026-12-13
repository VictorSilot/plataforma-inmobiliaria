import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { uploadRepairDocument } from './documents';
import type { RepairQuote, QuoteStatus } from '../types';
import type { RepairQuoteFormValues } from '../validation';

/**
 * Serviço de orçamentos (Etapa 9).
 *
 * O documento do orçamento (PDF ou foto) é enviado ao bucket
 * `repair-documents`. Se Storage não está disponível, o envio degrada
 * graciosamente para "pendiente/<arquivo>" (ver services/documents.ts) e o
 * orçamento se salva igualmente com esse caminho.
 *
 * Quando é criado o primeiro orçamento de um projeto pendente, o
 * projeto passa para 'quoted' (orçada). Aprovar um orçamento é
 * a aceitação do fornecedor escolhido; a aprovação do GASTO é
 * outra ação (services/repairs.ts: approveRepair) e é a que
 * registra quem aprovou, quando e o valor aprovado.
 */

/** Orçamentos de um projeto, do mais recente ao mais antigo. */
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
 * Cria um orçamento. Se um arquivo é anexado, é enviado ao Storage
 * (com degradação para "pendiente/..." se falhar). Retorna o
 * orçamento criado e se o documento chegou ao Storage.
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

  // O projeto passa para "orçada" ao receber seu primeiro orçamento.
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
 * Altera o estado de um orçamento (pendente → aprovado, rejeitado
 * ou vencido). Só um orçamento pendente pode mudar de estado.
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
  if (!current) throw new Error('Orçamento não encontrado ou não pertence à sua empresa.');
  if ((current as RepairQuote).status !== 'pending') {
    throw new Error('Só é possível alterar o estado de um orçamento pendente.');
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
