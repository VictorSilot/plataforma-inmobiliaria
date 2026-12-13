import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { findOverlappingVisits, type VisitCandidate, type VisitSlot } from './overlap';
import type { Visit, VisitOptions, VisitStatus, VisitWithRelations } from '../types';
import type { VisitResultFormValues, VisitScheduleFormValues } from '../validation';

/**
 * Serviço de visitas (Etapa 5).
 *
 * As consultas juntam imóvel, cliente e corretor em JavaScript (como
 * listCompanyMembers na Etapa 2) em vez de usar incorporações do
 * PostgREST, para não depender do nome gerado da chave estrangeira.
 *
 * Status: scheduled (agendada) → confirmed (confirmada) → done
 * (realizada, com resultado) | cancelled | no_show | rescheduled.
 * A sobreposição de agenda é um AVISO, não um bloqueio: o
 * serviço expõe findOverlappingVisits e o formulário mostra o
 * aviso e deixa confirmar.
 */

interface PropertyRow {
  id: string;
  code: string;
  title: string;
  address_street: string | null;
  address_number: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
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

function propertyAddress(property: PropertyRow | undefined): string {
  if (!property) return '—';
  const parts = [
    [property.address_street, property.address_number].filter(Boolean).join(' '),
    property.address_neighborhood,
    [property.address_city, property.address_state].filter(Boolean).join('/'),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

async function enrichVisits(visits: Visit[]): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  const propertyIds = [...new Set(visits.map((v) => v.property_id))];
  const clientIds = [...new Set(visits.map((v) => v.client_id))];
  const brokerIds = [...new Set(visits.map((v) => v.broker_id))];

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title, address_street, address_number, address_neighborhood, address_city, address_state')
    .in('id', propertyIds);
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: clients, error: clientsError } = await supabase
    .from('contacts')
    .select('id, full_name, phone')
    .in('id', clientIds);
  if (clientsError) throw new Error(errorMessage(clientsError));

  const { data: brokers, error: brokersError } = await supabase
    .from('brokers')
    .select('id, user_id, creci, creci_state')
    .in('id', brokerIds);
  if (brokersError) throw new Error(errorMessage(brokersError));

  const brokerRows = (brokers ?? []) as BrokerRow[];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', brokerRows.map((b) => b.user_id));
  if (profilesError) throw new Error(errorMessage(profilesError));

  const propertyById = new Map(
    ((properties ?? []) as PropertyRow[]).map((p) => [p.id, p]),
  );
  const clientById = new Map(((clients ?? []) as ContactRow[]).map((c) => [c.id, c]));
  const brokerById = new Map(brokerRows.map((b) => [b.id, b]));
  const profileById = new Map(
    ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
  );

  return visits.map((visit) => {
    const property = propertyById.get(visit.property_id);
    const client = clientById.get(visit.client_id);
    const broker = brokerById.get(visit.broker_id);
    const brokerProfile = broker ? profileById.get(broker.user_id) : undefined;
    return {
      ...visit,
      property_code: property?.code ?? '—',
      property_title: property?.title ?? 'Imóvel sem título',
      property_address: propertyAddress(property),
      client_name: client?.full_name ?? 'Cliente sem nome',
      client_phone: client?.phone ?? null,
      broker_name: brokerProfile?.full_name ?? 'Corretor sem nome',
      broker_creci: broker ? `${broker.creci} · ${broker.creci_state}` : '—',
    };
  });
}

export interface VisitFilters {
  brokerId?: string;
  status?: VisitStatus;
  /** De (yyyy-MM-dd, inclusive). */
  fromDate?: string;
  /** Até (yyyy-MM-dd, inclusive). */
  toDate?: string;
}

/** Visitas da empresa com filtros opcionais, ordenadas por data. */
export async function listVisits(
  companyId: string,
  filters: VisitFilters = {},
): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .order('scheduled_at', { ascending: true });
  if (filters.brokerId) query = query.eq('broker_id', filters.brokerId);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.fromDate) query = query.gte('scheduled_at', `${filters.fromDate}T00:00:00.000Z`);
  if (filters.toDate) query = query.lte('scheduled_at', `${filters.toDate}T23:59:59.999Z`);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichVisits((data ?? []) as Visit[]);
}

/** Uma visita com suas relações, ou null se não existir nesta empresa. */
export async function getVisit(
  companyId: string,
  visitId: string,
): Promise<VisitWithRelations | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', visitId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [enriched] = await enrichVisits([data as Visit]);
  return enriched;
}

/** Agenda uma visita (status inicial: agendada, salvo indicação contrária). */
export async function createVisit(
  companyId: string,
  input: VisitScheduleFormValues & { scheduled_at: string },
  createdBy: string | null,
): Promise<Visit> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('visits')
    .insert({
      company_id: companyId,
      property_id: input.property_id,
      client_id: input.client_id,
      broker_id: input.broker_id,
      scheduled_at: input.scheduled_at,
      duration_minutes: input.duration_minutes,
      status: input.status,
      created_by: createdBy,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Visit;
}

/** Edita os dados de agendamento de uma visita (data, hora, duração, participantes). */
export async function updateVisit(
  visitId: string,
  input: VisitScheduleFormValues & { scheduled_at: string },
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('visits')
    .update({
      property_id: input.property_id,
      client_id: input.client_id,
      broker_id: input.broker_id,
      scheduled_at: input.scheduled_at,
      duration_minutes: input.duration_minutes,
      status: input.status,
    })
    .eq('id', visitId);
  if (error) throw new Error(errorMessage(error));
}

/** Altera o status de uma visita (confirmar, cancelar, não compareceu, reagendada). */
export async function setVisitStatus(visitId: string, status: VisitStatus): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('visits').update({ status }).eq('id', visitId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Registra o resultado de uma visita realizada: marca a visita como
 * 'done' e salva resultado, nível de interesse, proposta, comentário e
 * próxima ação. Se o resultado for "sem interesse", o comentário é o
 * motivo do descarte (exigido pela validação).
 */
export async function recordVisitResult(
  visitId: string,
  result: VisitResultFormValues,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('visits')
    .update({
      status: 'done',
      outcome: result.outcome,
      interest_level: result.interest_level || null,
      proposal_value: result.proposal_value ?? null,
      feedback: result.feedback?.trim() || null,
      next_action: result.next_action?.trim() || null,
      next_action_at: result.next_action_at || null,
    })
    .eq('id', visitId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Próximas visitas (lembretes básicos): agendadas ou confirmadas
 * de agora até daqui a `daysAhead` dias. É a lista de
 * lembretes da agenda; os avisos por WhatsApp chegam na
 * Etapa 14.
 */
export async function listUpcomingVisits(
  companyId: string,
  daysAhead = 7,
  brokerId?: string,
): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  const now = new Date();
  const until = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  let query = supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .in('status', ['scheduled', 'confirmed'])
    .gte('scheduled_at', now.toISOString())
    .lte('scheduled_at', until.toISOString())
    .order('scheduled_at', { ascending: true });
  if (brokerId) query = query.eq('broker_id', brokerId);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichVisits((data ?? []) as Visit[]);
}

/** Histórico de visitas de um imóvel, da mais recente para a mais antiga. */
export async function listVisitsByProperty(
  companyId: string,
  propertyId: string,
): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .order('scheduled_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return enrichVisits((data ?? []) as Visit[]);
}

/** Histórico de visitas de um cliente, da mais recente para a mais antiga. */
export async function listVisitsByClient(
  companyId: string,
  clientId: string,
): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .eq('client_id', clientId)
    .order('scheduled_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return enrichVisits((data ?? []) as Visit[]);
}

/**
 * Visitas do corretor que se sobrepõem ao horário proposto.
 * Aviso, não bloqueio: o formulário as mostra e deixa confirmar.
 */
export async function findOverlappingVisitsForScheduling(
  companyId: string,
  candidate: VisitCandidate,
): Promise<VisitWithRelations[]> {
  const supabase = requireSupabase();
  const start = new Date(candidate.scheduled_at);
  // Janela ampla (±1 dia) para trazer as candidatas; a sobreposição exata
  // é calculada pela função pura com a duração de cada visita.
  const windowStart = new Date(start.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const windowEnd = new Date(start.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('visits')
    .select('*')
    .eq('company_id', companyId)
    .eq('broker_id', candidate.broker_id)
    .gte('scheduled_at', windowStart)
    .lte('scheduled_at', windowEnd);
  if (error) throw new Error(errorMessage(error));

  const overlapping = findOverlappingVisits(candidate, (data ?? []) as VisitSlot[]);
  return enrichVisits(overlapping as Visit[]);
}

/** Dados para os seletores do formulário de visita. */
export async function listVisitOptions(companyId: string): Promise<VisitOptions> {
  const supabase = requireSupabase();
  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title, status')
    .eq('company_id', companyId)
    .in('status', ['available', 'capture', 'under_negotiation'])
    .order('title');
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: clients, error: clientsError } = await supabase
    .from('contacts')
    .select('id, full_name, phone')
    .eq('company_id', companyId)
    .order('full_name');
  if (clientsError) throw new Error(errorMessage(clientsError));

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
    properties: ((properties ?? []) as Array<{ id: string; code: string; title: string; status: string }>),
    clients: ((clients ?? []) as ContactRow[]).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
    })),
    brokers: brokerRows.map((b) => ({
      id: b.id,
      full_name: profileById.get(b.user_id)?.full_name ?? 'Corretor sem nome',
      creci: b.creci,
      creci_state: b.creci_state,
    })),
  };
}
