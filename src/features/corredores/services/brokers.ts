import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Profile } from '@/types/database';
import type { Broker, BrokerDashboard, BrokerStatus, BrokerWithProfile } from '../types';
import type { BrokerFormValues } from '../validation';

/**
 * Serviço de corretores (Etapa 5).
 *
 * Um corretor é um perfil de usuário com CRECI (tabela brokers). As
 * consultas juntam os perfis em JavaScript (como listCompanyMembers na
 * Etapa 2) em vez de usar incorporações do PostgREST, para não
 * depender do nome gerado da chave estrangeira.
 *
 * Exclusão: não há exclusão física; desativar um corretor é colocar seu
 * status em 'inactive' (ou 'suspended'). Os registros vinculados
 * (captações, visitas) são mantidos.
 */

function toBrokerWithProfile(broker: Broker, profile: Profile | undefined): BrokerWithProfile {
  return {
    ...broker,
    full_name: profile?.full_name ?? 'Usuário sem perfil',
    email: profile?.email ?? '—',
    phone: profile?.phone ?? null,
    job_title: profile?.job_title ?? null,
    profile_status: profile?.status ?? 'inactive',
  };
}

async function fetchProfilesByIds(userIds: string[]): Promise<Map<string, Profile>> {
  const supabase = requireSupabase();
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) return new Map();
  const { data, error } = await supabase.from('profiles').select('*').in('id', uniqueIds);
  if (error) throw new Error(errorMessage(error));
  return new Map(((data ?? []) as Profile[]).map((profile) => [profile.id, profile]));
}

/** Corretores da empresa, com o nome e o e-mail do seu usuário. */
export async function listBrokers(companyId: string): Promise<BrokerWithProfile[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('brokers')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));

  const brokers = (data ?? []) as Broker[];
  const profiles = await fetchProfilesByIds(brokers.map((broker) => broker.user_id));
  return brokers.map((broker) => toBrokerWithProfile(broker, profiles.get(broker.user_id)));
}

/** Um corretor com seu perfil, ou null se não existir nesta empresa. */
export async function getBroker(
  companyId: string,
  brokerId: string,
): Promise<BrokerWithProfile | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('brokers')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', brokerId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;

  const broker = data as Broker;
  const profiles = await fetchProfilesByIds([broker.user_id]);
  return toBrokerWithProfile(broker, profiles.get(broker.user_id));
}

/** Cria a ficha de corretor vinculada a um usuário da empresa. */
export async function createBroker(
  companyId: string,
  input: BrokerFormValues,
): Promise<Broker> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('brokers')
    .insert({
      company_id: companyId,
      user_id: input.user_id,
      creci: input.creci,
      // A UF é salva em maiúsculas (o esquema aceita minúsculas).
      creci_state: input.creci_state.toUpperCase(),
      specialties: input.specialties ?? [],
      status: input.status ?? 'active',
      hired_at: input.hired_at || null,
      documents: input.documents ?? [],
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Broker;
}

/** Atualiza a ficha de um corretor (o usuário vinculado não muda). */
export async function updateBroker(
  brokerId: string,
  input: Omit<BrokerFormValues, 'user_id'>,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('brokers')
    .update({
      creci: input.creci,
      creci_state: input.creci_state.toUpperCase(),
      specialties: input.specialties ?? [],
      status: input.status ?? 'active',
      hired_at: input.hired_at || null,
      documents: input.documents ?? [],
    })
    .eq('id', brokerId);
  if (error) throw new Error(errorMessage(error));
}

/** Altera o status de um corretor (ativar / desativar / suspender). */
export async function setBrokerStatus(brokerId: string, status: BrokerStatus): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('brokers').update({ status }).eq('id', brokerId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Usuários da empresa que ainda não têm ficha de corretor.
 * Para o formulário de cadastro: um usuário só pode ser corretor uma
 * vez por empresa (UNIQUE company_id, user_id).
 */
export async function listAvailableProfiles(companyId: string): Promise<Profile[]> {
  const supabase = requireSupabase();
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('*')
    .eq('company_id', companyId)
    .eq('status', 'active')
    .order('full_name');
  if (profilesError) throw new Error(errorMessage(profilesError));

  const { data: brokers, error: brokersError } = await supabase
    .from('brokers')
    .select('user_id')
    .eq('company_id', companyId);
  if (brokersError) throw new Error(errorMessage(brokersError));

  const linkedUserIds = new Set(((brokers ?? []) as Array<{ user_id: string }>).map((b) => b.user_id));
  return ((profiles ?? []) as Profile[]).filter((profile) => !linkedUserIds.has(profile.id));
}

/**
 * Painel de um corretor: agregados somente leitura a partir das tabelas que
 * já existem (contatos atribuídos, captações e visitas). Não calcula
 * comissões: isso é a Etapa 7.
 */
export async function getBrokerDashboard(
  companyId: string,
  brokerId: string,
): Promise<BrokerDashboard> {
  const supabase = requireSupabase();
  const broker = await getBroker(companyId, brokerId);
  if (!broker) throw new Error('Corretor não encontrado.');

  const { data: clients, error: clientsError } = await supabase
    .from('contacts')
    .select('id, full_name, status')
    .eq('company_id', companyId)
    .eq('responsible_broker_id', brokerId)
    .order('full_name');
  if (clientsError) throw new Error(errorMessage(clientsError));

  const { data: captures, error: capturesError } = await supabase
    .from('captures')
    .select('id, property_id, status, capture_date, end_date')
    .eq('company_id', companyId)
    .eq('broker_id', brokerId)
    .order('capture_date', { ascending: false });
  if (capturesError) throw new Error(errorMessage(capturesError));

  const { data: visits, error: visitsError } = await supabase
    .from('visits')
    .select('id, property_id, client_id, scheduled_at, status, outcome')
    .eq('company_id', companyId)
    .eq('broker_id', brokerId)
    .order('scheduled_at', { ascending: false });
  if (visitsError) throw new Error(errorMessage(visitsError));

  const captureRows = (captures ?? []) as Array<{
    id: string;
    property_id: string;
    status: string;
    capture_date: string;
    end_date: string | null;
  }>;
  const visitRows = (visits ?? []) as Array<{
    id: string;
    property_id: string;
    client_id: string;
    scheduled_at: string;
    status: string;
    outcome: string | null;
  }>;

  const propertyIds = [...new Set(captureRows.map((c) => c.property_id))];
  const clientIds = [...new Set(visitRows.map((v) => v.client_id))];
  const visitPropertyIds = [...new Set(visitRows.map((v) => v.property_id))];

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title')
    .in('id', [...new Set([...propertyIds, ...visitPropertyIds])]);
  if (propertiesError) throw new Error(errorMessage(propertiesError));
  const propertyById = new Map(
    ((properties ?? []) as Array<{ id: string; code: string; title: string }>).map((p) => [p.id, p]),
  );

  const { data: visitClients, error: visitClientsError } = await supabase
    .from('contacts')
    .select('id, full_name')
    .in('id', clientIds);
  if (visitClientsError) throw new Error(errorMessage(visitClientsError));
  const clientById = new Map(
    ((visitClients ?? []) as Array<{ id: string; full_name: string }>).map((c) => [c.id, c]),
  );

  const nowIso = new Date().toISOString();
  return {
    broker,
    assignedClients: ((clients ?? []) as Array<{ id: string; full_name: string; status: string }>).map(
      (c) => ({ id: c.id, full_name: c.full_name, status: c.status }),
    ),
    captures: captureRows.map((c) => ({
      id: c.id,
      property_id: c.property_id,
      property_title: propertyById.get(c.property_id)?.title ?? 'Imóvel sem título',
      property_code: propertyById.get(c.property_id)?.code ?? '—',
      status: c.status,
      capture_date: c.capture_date,
      end_date: c.end_date,
    })),
    visits: visitRows.map((v) => ({
      id: v.id,
      property_id: v.property_id,
      property_title: propertyById.get(v.property_id)?.title ?? 'Imóvel sem título',
      client_id: v.client_id,
      client_name: clientById.get(v.client_id)?.full_name ?? 'Cliente sem nome',
      scheduled_at: v.scheduled_at,
      status: v.status,
      outcome: v.outcome,
    })),
    counts: {
      assignedClients: (clients ?? []).length,
      activeCaptures: captureRows.filter((c) => c.status === 'active').length,
      totalVisits: visitRows.length,
      upcomingVisits: visitRows.filter(
        (v) =>
          (v.status === 'scheduled' || v.status === 'confirmed') && v.scheduled_at >= nowIso,
      ).length,
      doneVisits: visitRows.filter((v) => v.status === 'done').length,
    },
  };
}
