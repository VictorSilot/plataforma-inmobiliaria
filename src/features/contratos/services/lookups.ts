import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ContractBroker,
  ContractCompany,
  ContractParty,
  ContractProperty,
} from '../types';

/**
 * Leituras de apoio para o gerador de contratos (Etapa 6).
 *
 * O módulo de contratos NÃO importa serviços de clientes, imóveis nem
 * corretores: lê diretamente os campos de que precisa dessas tabelas
 * (sob o mesmo RLS por empresa). Assim cada módulo continua autônomo
 * e o gerador só vê dados reais do sistema.
 */

const PARTY_SELECT =
  'id, full_name, cpf, cnpj, rg, email, phone, whatsapp, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip_code';

const PROPERTY_SELECT =
  'id, code, title, type, purpose, status, owner_id, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip_code, bedrooms, bathrooms, suites, garages, total_area_m2, built_area_m2, commercial_code, sale_price, rent_price, condo_fee';

/** Contatos da empresa para os seletores de cliente e proprietário. */
export async function listContractParties(companyId: string): Promise<ContractParty[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(PARTY_SELECT)
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .order('full_name', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContractParty[];
}

/** Um contato da empresa com todos os seus dados, ou null. */
export async function getContractParty(
  companyId: string,
  contactId: string,
): Promise<ContractParty | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(PARTY_SELECT)
    .eq('company_id', companyId)
    .eq('id', contactId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractParty | null;
}

/** Imóveis da empresa para o seletor do gerador. */
export async function listContractProperties(companyId: string): Promise<ContractProperty[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select(PROPERTY_SELECT)
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .neq('status', 'inactive')
    .order('code', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContractProperty[];
}

/** Um imóvel da empresa com todos os seus dados, ou null. */
export async function getContractProperty(
  companyId: string,
  propertyId: string,
): Promise<ContractProperty | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select(PROPERTY_SELECT)
    .eq('company_id', companyId)
    .eq('id', propertyId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractProperty | null;
}

/** Corretores ativos da empresa (opcional no gerador). */
export async function listContractBrokers(companyId: string): Promise<ContractBroker[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('brokers')
    .select('*')
    .eq('company_id', companyId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));

  const brokers = (data ?? []) as Array<{ id: string; user_id: string; creci: string; creci_state: string }>;
  if (brokers.length === 0) return [];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('company_id', companyId)
    .in('id', [...new Set(brokers.map((broker) => broker.user_id))]);
  if (profilesError) throw new Error(errorMessage(profilesError));
  const names = new Map(
    ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p.full_name]),
  );
  return brokers.map((broker) => ({
    id: broker.id,
    creci: broker.creci,
    creci_state: broker.creci_state,
    full_name: names.get(broker.user_id) ?? 'Usuário sem perfil',
  }));
}

/** Dados da empresa para preencher {{empresa_*}}. */
export async function getContractCompany(companyId: string): Promise<ContractCompany | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('companies')
    .select('id, legal_name, trade_name, cnpj, creci_juridico, email, phone, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip_code')
    .eq('id', companyId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractCompany | null;
}

/** Nome de um perfil da empresa (para mostrar quem aprovou), ou null. */
export async function getProfileName(
  companyId: string,
  profileId: string,
): Promise<string | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('company_id', companyId)
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data as { full_name: string } | null)?.full_name ?? null;
}
