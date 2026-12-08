import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Contract, ContractData, ContractStatus, ContractVersion } from '../types';

/**
 * Servicio de contratos (Etapa 6, modelo §6.2 y §6.3).
 *
 * Estados (modelo §2): draft → pending_signature → active → expired /
 * terminated; draft → cancelled. REGLA: un borrador NUNCA pasa a
 * vigente sin confirmación explícita. `activateContract` exige el
 * parámetro `confirmed: true` y registra quién aprobó y cuándo
 * (`approved_by` / `approved_at`); sin esa confirmación lanza un error
 * y el contrato sigue en borrador.
 *
 * Los datos editables (`data`) solo se pueden cambiar mientras el
 * contrato es borrador: cambiar un dato de un contrato vigente exige
 * regenerar el documento, que crea una versión nueva (ver
 * services/generate.ts) en lugar de reescribir el historial.
 */

export interface ContractFilters {
  status?: ContractStatus | '';
  search?: string;
}

export interface CreateContractInput {
  templateId?: string | null;
  templateVersion?: number | null;
  propertyId?: string | null;
  ownerId?: string | null;
  clientId?: string | null;
  brokerId?: string | null;
  title: string;
  data: ContractData;
}

/** Contratos de la empresa, con búsqueda por título y filtro por estado. */
export async function listContracts(
  companyId: string,
  filters: ContractFilters = {},
): Promise<Contract[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('contracts')
    .select('*')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false });

  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[%_]/g, '')}%`;
    query = query.or(`title.ilike.${pattern}`);
  }
  if (filters.status) query = query.eq('status', filters.status);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Contract[];
}

/** Un contrato de la empresa, o null si no existe / no es de la empresa. */
export async function getContract(
  companyId: string,
  contractId: string,
): Promise<Contract | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contracts')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', contractId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as Contract | null;
}

/** Crea un contrato en borrador. El PDF y la versión 1 se generan aparte. */
export async function createContract(
  companyId: string,
  input: CreateContractInput,
  userId: string | null,
): Promise<Contract> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contracts')
    .insert({
      company_id: companyId,
      template_id: input.templateId ?? null,
      template_version: input.templateVersion ?? null,
      property_id: input.propertyId ?? null,
      owner_id: input.ownerId ?? null,
      client_id: input.clientId ?? null,
      broker_id: input.brokerId ?? null,
      title: input.title.trim(),
      data: input.data,
      status: 'draft',
      created_by: userId,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Contract;
}

/** Cambia los datos de un contrato en borrador. */
export async function updateContractData(
  companyId: string,
  contractId: string,
  data: ContractData,
): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato no encontrado.');
  if (current.status !== 'draft') {
    throw new Error('Solo se pueden editar los datos de un contrato en borrador.');
  }
  const { data: updated, error } = await supabase
    .from('contracts')
    .update({ data })
    .eq('company_id', companyId)
    .eq('id', contractId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return updated as Contract;
}

/**
 * Activa un contrato (borrador o pendiente de firma → vigente).
 *
 * EXIGE confirmación explícita: `options.confirmed` debe ser `true`.
 * Sin ella lanza un error y NO toca el contrato. Registra quién aprobó
 * y cuándo.
 */
export async function activateContract(
  companyId: string,
  contractId: string,
  userId: string | null,
  options: { confirmed: boolean },
): Promise<Contract> {
  if (!options.confirmed) {
    throw new Error(
      'La activación de un contrato requiere confirmación explícita: un borrador no se marca como vigente sin confirmarlo.',
    );
  }
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato no encontrado.');
  if (current.status !== 'draft' && current.status !== 'pending_signature') {
    throw new Error(`No se puede activar un contrato en estado "${current.status}".`);
  }
  const { data, error } = await supabase
    .from('contracts')
    .update({
      status: 'active',
      approved_by: userId,
      approved_at: new Date().toISOString(),
    })
    .eq('company_id', companyId)
    .eq('id', contractId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Contract;
}

/** Marca un borrador como pendiente de firma. */
export async function markPendingSignature(
  companyId: string,
  contractId: string,
): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato no encontrado.');
  if (current.status !== 'draft') {
    throw new Error(`No se puede marcar como pendiente de firma un contrato en estado "${current.status}".`);
  }
  const { data, error } = await supabase
    .from('contracts')
    .update({ status: 'pending_signature' })
    .eq('company_id', companyId)
    .eq('id', contractId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Contract;
}

/** Rescinde un contrato vigente o pendiente de firma. */
export async function terminateContract(companyId: string, contractId: string): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato no encontrado.');
  if (current.status !== 'active' && current.status !== 'pending_signature') {
    throw new Error(`No se puede rescindir un contrato en estado "${current.status}".`);
  }
  const { data, error } = await supabase
    .from('contracts')
    .update({ status: 'terminated' })
    .eq('company_id', companyId)
    .eq('id', contractId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Contract;
}

/** Cancela un contrato en borrador. */
export async function cancelContract(companyId: string, contractId: string): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato no encontrado.');
  if (current.status !== 'draft') {
    throw new Error(`Solo se puede cancelar un contrato en borrador (estado actual: "${current.status}").`);
  }
  const { data, error } = await supabase
    .from('contracts')
    .update({ status: 'cancelled' })
    .eq('company_id', companyId)
    .eq('id', contractId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Contract;
}

/** Historial de versiones de un contrato, de la más reciente a la más antigua. */
export async function listContractVersions(
  companyId: string,
  contractId: string,
): Promise<ContractVersion[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contract_versions')
    .select('*')
    .eq('company_id', companyId)
    .eq('contract_id', contractId)
    .order('version_number', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContractVersion[];
}

/** Una versión concreta del contrato, o null si no existe. */
export async function getContractVersion(
  companyId: string,
  contractId: string,
  versionNumber: number,
): Promise<ContractVersion | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contract_versions')
    .select('*')
    .eq('company_id', companyId)
    .eq('contract_id', contractId)
    .eq('version_number', versionNumber)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractVersion | null;
}
