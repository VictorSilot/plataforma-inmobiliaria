import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { ValuationOptions, ValuationPropertyPhoto } from '../types';

/**
 * Dados de apoio do módulo de avaliações (Etapa 10).
 *
 * O módulo NÃO importa serviços de imóveis, clientes nem corretores:
 * lê só os campos que usa, como em contratos/services/lookups.ts.
 * Assim cada módulo continua sendo autônomo.
 */

interface PropertyRow {
  id: string;
  code: string;
  title: string;
  address_neighborhood: string | null;
  address_city: string | null;
  type: string;
  condition: string | null;
  total_area_m2: number | null;
  built_area_m2: number | null;
  bedrooms: number;
}

interface ContactRow {
  id: string;
  full_name: string;
  phone: string | null;
}

interface BrokerRow {
  id: string;
  user_id: string;
  creci: string;
  creci_state: string;
}

/** Dados para os listas suspensas do formulário de avaliação. */
export async function listValuationOptions(companyId: string): Promise<ValuationOptions> {
  const supabase = requireSupabase();

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select(
      'id, code, title, address_neighborhood, address_city, type, condition, total_area_m2, built_area_m2, bedrooms',
    )
    .eq('company_id', companyId)
    .order('title');
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name, phone')
    .eq('company_id', companyId)
    .order('full_name');
  if (contactsError) throw new Error(errorMessage(contactsError));

  const { data: brokers, error: brokersError } = await supabase
    .from('brokers')
    .select('id, user_id, creci, creci_state')
    .eq('company_id', companyId)
    .eq('status', 'active')
    .order('created_at');
  if (brokersError) throw new Error(errorMessage(brokersError));

  const brokerRows = (brokers ?? []) as BrokerRow[];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', brokerRows.map((b) => b.user_id));
  if (profilesError) throw new Error(errorMessage(profilesError));
  const profileById = new Map(
    ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
  );

  return {
    properties: ((properties ?? []) as PropertyRow[]).map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      address_neighborhood: p.address_neighborhood,
      address_city: p.address_city,
      type: p.type as ValuationOptions['properties'][number]['type'],
      condition: p.condition as ValuationOptions['properties'][number]['condition'],
      total_area_m2: p.total_area_m2,
      built_area_m2: p.built_area_m2,
      bedrooms: p.bedrooms,
    })),
    contacts: ((contacts ?? []) as ContactRow[]).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
    })),
    appraisers: brokerRows.map((b) => ({
      id: b.id,
      full_name: profileById.get(b.user_id)?.full_name ?? 'Corretor sem nome',
      creci: b.creci,
      creci_state: b.creci_state,
    })),
  };
}

/**
 * Fotos do imóvel (property_media) para mostrá-las na ficha de
 * a avaliação. Só metadados: a foto em si vive em Storage e a
 * galeria a mostra como pendente se o caminho começa por
 * "pendiente/" (mesmo padrão que a Etapa 4).
 */
export async function listPropertyPhotos(
  companyId: string,
  propertyId: string,
): Promise<ValuationPropertyPhoto[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('property_media')
    .select('id, storage_path, file_name, caption, is_cover')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ValuationPropertyPhoto[];
}
