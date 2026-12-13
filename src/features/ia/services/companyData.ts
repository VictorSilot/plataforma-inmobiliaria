/**
 * Carregamento de dados reais para o assistente local (Etapa 14).
 *
 * Tudo passa por RLS: as consultas só veem dados da empresa do
 * usuário. O snapshot resultante é a ÚNICA fonte do assistente
 * local (services/localAssistant.ts): se um dado não estiver aqui, o
 * assistente diz que não o tem, nunca o inventa.
 *
 * Janelas fixas (documentadas, não configuráveis nesta etapa):
 *  - cobranças a vencer: vencimento nos próximos 7 dias.
 *  - contratos a vencer: fim da vigência nos próximos 30 dias.
 *  - próximas visitas: programadas nos próximos 7 dias.
 */
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  CompanyDataSnapshot,
  ExpiringContractSummary,
  RecentContactSummary,
  RentChargeSummary,
  UpcomingVisitSummary,
} from '../types';

export const UPCOMING_CHARGES_DAYS = 7;
export const EXPIRING_CONTRACTS_DAYS = 30;
export const UPCOMING_VISITS_DAYS = 7;
export const RECENT_CONTACTS_LIMIT = 5;

type SupabaseClient = ReturnType<typeof requireSupabase>;

interface ContactRow {
  id: string;
  full_name: string;
  status: string;
  created_at: string;
}

interface PropertyRow {
  id: string;
  code: string;
  title: string;
  status: string;
}

interface RentalContractRow {
  id: string;
  property_id: string;
  tenant_id: string;
  end_date: string;
  monthly_value: number;
  status: string;
}

interface RentChargeRow {
  id: string;
  rental_contract_id: string;
  reference_month: string;
  due_date: string;
  expected_value: number;
  paid_value: number;
  status: string;
}

interface VisitRow {
  id: string;
  property_id: string;
  client_id: string;
  scheduled_at: string;
  status: string;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

function isOverdue(charge: RentChargeRow, today: string): boolean {
  const pending = charge.expected_value - charge.paid_value;
  if (charge.status === 'overdue') return true;
  return (
    pending > 0 &&
    (charge.status === 'pending' || charge.status === 'partially_paid') &&
    dateOnly(charge.due_date) < today
  );
}

/**
 * Carrega o snapshot de dados da empresa. `now` é injetável para
 * testes (as janelas são calculadas a partir dessa data).
 */
export async function loadCompanyDataSnapshot(
  companyId: string,
  now: Date = new Date(),
): Promise<CompanyDataSnapshot> {
  const supabase: SupabaseClient = requireSupabase();
  const today = dateOnly(now.toISOString());
  const chargesUntil = dateOnly(addDays(now, UPCOMING_CHARGES_DAYS).toISOString());
  const contractsUntil = dateOnly(addDays(now, EXPIRING_CONTRACTS_DAYS).toISOString());
  const visitsUntil = addDays(now, UPCOMING_VISITS_DAYS).toISOString();

  const [contactsRes, propertiesRes, contractsRes, chargesRes, visitsRes] = await Promise.all([
    // Sem limite: a lista completa (id + nome) resolve também os
    // nomes de inquilinos e clientes dos demais módulos. É uma
    // agência pequena; se a carteira crescer, esta consulta deverá
    // ser paginada ou resolvida com uma view na Etapa 15.
    supabase
      .from('contacts')
      .select('id, full_name, status, created_at')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false }),
    supabase.from('properties').select('id, code, title, status').eq('company_id', companyId),
    supabase
      .from('rental_contracts')
      .select('id, property_id, tenant_id, end_date, monthly_value, status')
      .eq('company_id', companyId)
      .eq('status', 'active'),
    supabase
      .from('rent_charges')
      .select(
        'id, rental_contract_id, reference_month, due_date, expected_value, paid_value, status',
      )
      .eq('company_id', companyId)
      .in('status', ['pending', 'partially_paid', 'overdue']),
    supabase
      .from('visits')
      .select('id, property_id, client_id, scheduled_at, status')
      .eq('company_id', companyId)
      .in('status', ['scheduled', 'confirmed'])
      .gte('scheduled_at', now.toISOString())
      .lte('scheduled_at', visitsUntil),
  ]);

  for (const [name, res] of [
    ['contacts', contactsRes],
    ['properties', propertiesRes],
    ['rental_contracts', contractsRes],
    ['rent_charges', chargesRes],
    ['visits', visitsRes],
  ] as const) {
    if (res.error) throw new Error(`Não foi possível carregar os dados (${name}): ${errorMessage(res.error)}`);
  }

  const contacts = (contactsRes.data ?? []) as ContactRow[];
  const properties = (propertiesRes.data ?? []) as PropertyRow[];
  const contracts = (contractsRes.data ?? []) as RentalContractRow[];
  const charges = (chargesRes.data ?? []) as RentChargeRow[];
  const visits = (visitsRes.data ?? []) as VisitRow[];

  const contactById = new Map(contacts.map((c) => [c.id, c]));
  // Se um inquilino ou cliente não pôde ser carregado (por exemplo, foi
  // excluído ou o usuário não tem permissão para vê-lo), NÃO se inventa
  // um nome: mostra-se o identificador parcial para a equipe
  // poder localizá-lo no CRM.
  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const contractById = new Map(contracts.map((c) => [c.id, c]));

  const contactName = (id: string): string =>
    contactById.get(id)?.full_name ?? `Contato ${id.slice(0, 8)}`;
  const propertyLabel = (id: string): string => {
    const property = propertyById.get(id);
    return property ? `${property.code} — ${property.title}` : `Imóvel ${id.slice(0, 8)}`;
  };

  const toChargeSummary = (charge: RentChargeRow): RentChargeSummary => {
    const contract = contractById.get(charge.rental_contract_id);
    return {
      id: charge.id,
      rentalContractId: charge.rental_contract_id,
      tenantName: contract ? contactName(contract.tenant_id) : 'Inquilino não identificado',
      propertyLabel: contract ? propertyLabel(contract.property_id) : 'Imóvel não identificado',
      referenceMonth: charge.reference_month,
      dueDate: charge.due_date,
      expectedValue: Number(charge.expected_value),
      paidValue: Number(charge.paid_value),
      status: charge.status,
    };
  };

  const overdueCharges = charges.filter((c) => isOverdue(c, today)).map(toChargeSummary);
  const upcomingCharges = charges
    .filter(
      (c) =>
        !isOverdue(c, today) &&
        dateOnly(c.due_date) >= today &&
        dateOnly(c.due_date) <= chargesUntil,
    )
    .map(toChargeSummary);

  const expiringContracts: ExpiringContractSummary[] = contracts
    .filter((c) => dateOnly(c.end_date) >= today && dateOnly(c.end_date) <= contractsUntil)
    .map((c) => ({
      id: c.id,
      tenantName: contactName(c.tenant_id),
      propertyLabel: propertyLabel(c.property_id),
      endDate: c.end_date,
      monthlyValue: Number(c.monthly_value),
    }));

  const upcomingVisits: UpcomingVisitSummary[] = visits.map((v) => ({
    id: v.id,
    scheduledAt: v.scheduled_at,
    propertyLabel: propertyLabel(v.property_id),
    clientName: contactName(v.client_id),
    status: v.status,
  }));

  const recentContacts: RecentContactSummary[] = contacts
    .slice(0, RECENT_CONTACTS_LIMIT)
    .map((c) => ({
      id: c.id,
      fullName: c.full_name,
      status: c.status,
      createdAt: c.created_at,
    }));

  return {
    companyId,
    generatedAt: now.toISOString(),
    contactsTotal: contacts.length,
    recentContacts,
    activeRentalsCount: contracts.length,
    availablePropertiesCount: properties.filter((p) => p.status === 'available').length,
    overdueCharges,
    upcomingCharges,
    expiringContracts,
    upcomingVisits,
  };
}
