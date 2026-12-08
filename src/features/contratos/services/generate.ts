import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Contract, ContractData, ContractTemplate, ContractVersion } from '../types';
import { fillTemplate } from './variables';
import { generateContractPdf } from './pdf';
import { uploadContractPdf } from './storage';

/**
 * Generación y regeneración del documento de un contrato (Etapa 6).
 *
 * Cada generación crea una NUEVA versión inmutable (contract_versions)
 * con su instantánea de `data` y su propio PDF; las versiones anteriores
 * se conservan. El contrato apunta siempre al PDF de la versión más
 * reciente.
 *
 * Flujo: rellenar la plantilla con los datos → generar el PDF (idioma
 * de la plantilla) → subirlo a Storage (con degradación a `pendiente/…`
 * si Storage no está disponible) → registrar la versión → actualizar
 * el contrato. Si falta algún dato, el PDF se genera igual con el
 * marcador visible y se informa en `missingVariables`: nunca se
 * inventa un valor para completar el documento.
 */

export interface GenerateContractDocumentResult {
  /** Versión creada (la más reciente). */
  version: ContractVersion;
  /** Contrato actualizado (datos + ruta del PDF más reciente). */
  contract: Contract;
  /** Bytes del PDF generado. */
  pdfBytes: Uint8Array;
  /** Ruta guardada en la base (real o `pendiente/…`). */
  storagePath: string;
  /** false cuando el PDF no llegó a Storage (ver services/storage.ts). */
  uploaded: boolean;
  /** Variables de la plantilla sin valor en esta generación. */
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
 * Genera (o regenera) el PDF de un contrato a partir de su plantilla y
 * sus datos, y registra la nueva versión. `data` sustituye a los datos
 * actuales del contrato cuando se pasa; si no, se usan los guardados.
 *
 * Solo se puede regenerar un contrato en borrador, pendiente de firma
 * o vigente: un contrato rescindido, vencido o cancelado no se
 * regenera (su historial queda cerrado).
 */
export async function generateContractDocument(
  companyId: string,
  contract: Contract,
  template: ContractTemplate,
  userId: string | null,
  data?: ContractData,
): Promise<GenerateContractDocumentResult> {
  if (contract.status === 'terminated' || contract.status === 'expired' || contract.status === 'cancelled') {
    throw new Error(`No se puede generar el documento de un contrato en estado "${contract.status}".`);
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
