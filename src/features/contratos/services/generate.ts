import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Contract, ContractData, ContractTemplate, ContractVersion } from '../types';
import { fillTemplate } from './variables';
import { generateContractPdf } from './pdf';
import { uploadContractPdf } from './storage';

/**
 * Geração e regeneração do documento de um contrato (Etapa 6).
 *
 * Cada geração cria uma NOVA versão imutável (contract_versions)
 * com seu retrato de `data` e seu próprio PDF; as versões anteriores
 * são conservadas. O contrato aponta sempre para o PDF da versão mais
 * recente.
 *
 * Fluxo: preencher o modelo com os dados → gerar o PDF (idioma
 * do modelo) → enviá-lo ao Storage (com degradação para `pendiente/…`
 * se o Storage não estiver disponível) → registrar a versão → atualizar
 * o contrato. Se faltar algum dado, o PDF é gerado mesmo assim com o
 * marcador visível e isso é informado em `missingVariables`: nunca se
 * inventa um valor para completar o documento.
 */

export interface GenerateContractDocumentResult {
  /** Versão criada (a mais recente). */
  version: ContractVersion;
  /** Contrato atualizado (dados + caminho do PDF mais recente). */
  contract: Contract;
  /** Bytes do PDF gerado. */
  pdfBytes: Uint8Array;
  /** Caminho guardado no banco (real ou `pendiente/…`). */
  storagePath: string;
  /** false quando o PDF não chegou ao Storage (ver services/storage.ts). */
  uploaded: boolean;
  /** Variáveis do modelo sem valor nesta geração. */
  missingVariables: string[];
}

async function nextVersionNumber(companyId: string, contractId: string): Promise<number> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contract_versions')
    .select('version_number')
    .eq('company_id', companyId)
    .eq('contract_id', contractId)
    .order('version_number', { ascending: false })
    .limit(1);
  if (error) throw new Error(errorMessage(error));
  const latest = (data ?? []) as Array<{ version_number: number }>;
  return (latest[0]?.version_number ?? 0) + 1;
}

/**
 * Gera (ou regenera) o PDF de um contrato a partir de seu modelo e
 * seus dados, e registra a nova versão. `data` substitui os dados
 * atuais do contrato quando é passado; se não, são usados os guardados.
 *
 * Só é possível regenerar um contrato em rascunho, pendente de assinatura
 * ou vigente: um contrato rescindido, vencido ou cancelado não é
 * regenerado (seu histórico fica fechado).
 */
export async function generateContractDocument(
  companyId: string,
  contract: Contract,
  template: ContractTemplate,
  userId: string | null,
  data?: ContractData,
): Promise<GenerateContractDocumentResult> {
  if (contract.status === 'terminated' || contract.status === 'expired' || contract.status === 'cancelled') {
    throw new Error(`Não é possível gerar o documento de um contrato no estado "${contract.status}".`);
  }
  const supabase = requireSupabase();
  const finalData = data ?? contract.data;

  const { text, missing } = fillTemplate(template.body, finalData, template.fields_schema);
  const versionNumber = await nextVersionNumber(companyId, contract.id);
  const pdfBytes = await generateContractPdf({
    title: contract.title,
    templateName: template.name,
    language: template.language,
    body: text,
    version: versionNumber,
    footerLine: [
      finalData.empresa_nome ?? finalData.empresa_nombre,
      finalData.empresa_creci ? `CRECI ${finalData.empresa_creci}` : null,
      finalData.corretor_nome
        ? `${finalData.corretor_nome}${finalData.corretor_creci ? ` · CRECI ${finalData.corretor_creci}` : ''}`
        : null,
    ].filter(Boolean).join('  ·  ') || undefined,
  });
  const { storagePath, uploaded } = await uploadContractPdf(
    companyId,
    contract.id,
    versionNumber,
    pdfBytes,
  );

  const { data: version, error: versionError } = await supabase
    .from('contract_versions')
    .insert({
      company_id: companyId,
      contract_id: contract.id,
      version_number: versionNumber,
      data: finalData,
      pdf_storage_path: storagePath,
      signature_status: 'pending',
      created_by: userId,
    })
    .select()
    .single();
  if (versionError) throw new Error(errorMessage(versionError));

  const { data: updated, error: updateError } = await supabase
    .from('contracts')
    .update({
      data: finalData,
      pdf_storage_path: storagePath,
      template_version: template.version,
    })
    .eq('company_id', companyId)
    .eq('id', contract.id)
    .select()
    .single();
  if (updateError) throw new Error(errorMessage(updateError));

  return {
    version: version as ContractVersion,
    contract: updated as Contract,
    pdfBytes,
    storagePath,
    uploaded,
    missingVariables: missing,
  };
}
