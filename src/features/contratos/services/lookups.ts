import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ContractBroker,
  ContractCompany,
  ContractParty,
  ContractProperty,
} from '../types';

/**
 * Lecturas de apoyo para el generador de contratos (Etapa 6).
 *
 * El módulo de contratos NO importa servicios de clientes, inmuebles ni
 * corredores: lee directamente los campos que necesita de esas tablas
 * (bajo el mismo RLS por empresa). Así cada módulo sigue siendo autónomo
 * y el generador solo ve datos reales del sistema.
 */

const PARTY_SELECT =
  'id, full_name, cpf, cnpj, rg, email, phone, whatsapp, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip_code';

const PROPERTY_SELECT =
  'id, code, title, type, purpose, status, owner_id, address_street, address_number, address_complement, address_neighborhood, address_city, address_state, address_zip_code, bedrooms, bathrooms, total_area_m2, sale_price, rent_price, condo_fee';

/** Contactos de la empresa para los selectores de cliente y propietario. */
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

/** Un contacto de la empresa con todos sus datos, o null. */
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

/** Inmuebles de la empresa para el selector del generador. */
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

/** Un inmueble de la empresa con todos sus datos, o null. */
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

/** Corredores activos de la empresa (opcional en el generador). */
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
    full_name: names.get(broker.user_id) ?? 'Usuario sin perfil',
  }));
}

/** Datos de la empresa para rellenar {{empresa_*}}. */
export async function getContractCompany(companyId: string): Promise<ContractCompany | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('companies')
    .select('id, legal_name, trade_name, email, phone')
    .eq('id', companyId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as ContractCompany | null;
}

/** Nombre de un perfil de la empresa (para mostrar quién aprobó), o null. */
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
