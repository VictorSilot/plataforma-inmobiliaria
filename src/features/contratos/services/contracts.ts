import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Contract, ContractData, ContractStatus, ContractVersion } from '../types';

/**
 * Serviço de contratos (Etapa 6, modelo §6.2 e §6.3).
 *
 * Estados (modelo §2): draft → pending_signature → active → expired /
 * terminated; draft → cancelled. REGRA: um rascunho NUNCA passa a
 * vigente sem confirmação explícita. `activateContract` exige o
 * parâmetro `confirmed: true` e registra quem aprovou e quando
 * (`approved_by` / `approved_at`); sem essa confirmação, lança um erro
 * e o contrato continua em rascunho.
 *
 * Os dados editáveis (`data`) só podem ser alterados enquanto o
 * contrato é rascunho: alterar um dado de um contrato vigente exige
 * regenerar o documento, que cria uma nova versão (ver
 * services/generate.ts) em vez de reescrever o histórico.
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

/** Contratos da empresa, com busca por título e filtro por estado. */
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

/** Um contrato da empresa, ou null se não existir / não for da empresa. */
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

/** Cria um contrato em rascunho. O PDF e a versão 1 são gerados à parte. */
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

/** Altera os dados de um contrato em rascunho. */
export async function updateContractData(
  companyId: string,
  contractId: string,
  data: ContractData,
): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato não encontrado.');
  if (current.status !== 'draft') {
    throw new Error('Só é possível editar os dados de um contrato em rascunho.');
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
 * Ativa um contrato (rascunho ou pendente de assinatura → vigente).
 *
 * EXIGE confirmação explícita: `options.confirmed` deve ser `true`.
 * Sem ela, lança um erro e NÃO toca no contrato. Registra quem aprovou
 * e quando.
 */
export async function activateContract(
  companyId: string,
  contractId: string,
  userId: string | null,
  options: { confirmed: boolean },
): Promise<Contract> {
  if (!options.confirmed) {
    throw new Error(
      'A ativação de um contrato requer confirmação explícita: um rascunho não é marcado como vigente sem confirmação.',
    );
  }
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato não encontrado.');
  if (current.status !== 'draft' && current.status !== 'pending_signature') {
    throw new Error(`Não é possível ativar um contrato no estado "${current.status}".`);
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

/** Marca um rascunho como pendente de assinatura. */
export async function markPendingSignature(
  companyId: string,
  contractId: string,
): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato não encontrado.');
  if (current.status !== 'draft') {
    throw new Error(`Não é possível marcar como pendente de assinatura um contrato no estado "${current.status}".`);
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

/** Rescinde um contrato vigente ou pendente de assinatura. */
export async function terminateContract(companyId: string, contractId: string): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato não encontrado.');
  if (current.status !== 'active' && current.status !== 'pending_signature') {
    throw new Error(`Não é possível rescindir um contrato no estado "${current.status}".`);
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

/** Cancela um contrato em rascunho. */
export async function cancelContract(companyId: string, contractId: string): Promise<Contract> {
  const supabase = requireSupabase();
  const current = await getContract(companyId, contractId);
  if (!current) throw new Error('Contrato não encontrado.');
  if (current.status !== 'draft') {
    throw new Error(`Só é possível cancelar um contrato em rascunho (estado atual: "${current.status}").`);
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

/** Histórico de versões de um contrato, da mais recente à mais antiga. */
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

/** Uma versão concreta do contrato, ou null se não existir. */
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
