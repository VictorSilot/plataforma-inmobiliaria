import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CaseContact, CaseExpert, CaseProperty } from '../types';

/**
 * Lecturas de apoyo para las pericias judiciales (Etapa 11).
 *
 * El módulo de pericias NO importa servicios de clientes, inmuebles ni
 * corredores: lee directamente los campos que necesita de esas tablas
 * (bajo el mismo RLS por empresa). Así cada módulo sigue siendo autónomo
 * y el expediente solo ve datos reales del sistema.
 */

const CONTACT_SELECT = 'id, full_name, email, phone';
const PROPERTY_SELECT = 'id, code, title';

/** Contactos de la empresa para los selectores de partes y abogados. */
export async function listCaseContacts(companyId: string): Promise<CaseContact[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(CONTACT_SELECT)
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .order('full_name', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CaseContact[];
}

/** Un contacto de la empresa, o null. */
export async function getCaseContact(
  companyId: string,
  contactId: string,
): Promise<CaseContact | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(CONTACT_SELECT)
    .eq('company_id', companyId)
    .eq('id', contactId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as CaseContact | null;
}

/** Nombre de un contacto de la empresa, o null. */
export async function getCaseContactName(
  companyId: string,
  contactId: string | null | undefined,
): Promise<string | null> {
  if (!contactId) return null;
  const contact = await getCaseContact(companyId, contactId);
  return contact?.full_name ?? null;
}

/** Corretores activos de la empresa (peritos designables). */
export async function listCaseExperts(companyId: string): Promise<CaseExpert[]> {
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

/** Nombre del perito designado (corretor), o null. */
export async function getCaseExpertName(
  companyId: string,
  expertId: string | null | undefined,
): Promise<string | null> {
  if (!expertId) return null;
  const experts = await listCaseExperts(companyId);
  const expert = experts.find((e) => e.id === expertId);
  return expert ? `${expert.full_name} (CRECI ${expert.creci}-${expert.creci_state})` : null;
}

/** Inmuebles de la empresa para el selector de la diligencia. */
export async function listCaseProperties(companyId: string): Promise<CaseProperty[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select(PROPERTY_SELECT)
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .neq('status', 'inactive')
    .order('code', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CaseProperty[];
}

/** Nombre de un perfil de la empresa (para mostrar quién aprobó), o null. */
export async function getCaseProfileName(
  companyId: string,
  profileId: string | null | undefined,
): Promise<string | null> {
  if (!profileId) return null;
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
