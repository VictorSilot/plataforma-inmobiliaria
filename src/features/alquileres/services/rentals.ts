import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  RentCharge,
  RentalContract,
  RentalContractStatus,
  RentalContractWithRelations,
  RentalOptions,
  RentPayment,
} from '../types';
import type { RentChargeFormValues, RentalContractFormValues } from '../validation';

/**
 * Servicio de alquileres (Etapa 7).
 *
 * Las consultas unen inmueble, contactos y corredor en JavaScript (como
 * en visitas/services/visits.ts) en lugar de usar incrustaciones de
 * PostgREST, para no depender del nombre generado de la clave foránea.
 *
 * Borrado: no hay borrado físico; un alquiler se termina o se cancela
 * cambiando su estado. Los cargos, pagos y liquidaciones se conservan.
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

async function enrichRentals(rentals: RentalContract[]): Promise<RentalContractWithRelations[]> {
  const supabase = requireSupabase();
  const propertyIds = [...new Set(rentals.map((r) => r.property_id))];
  const ownerIds = [...new Set(rentals.map((r) => r.owner_id))];
  const tenantIds = [...new Set(rentals.map((r) => r.tenant_id))];
  const brokerIds = [...new Set(rentals.map((r) => r.broker_id).filter((id): id is string => id !== null))];

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title, address_street, address_number, address_neighborhood, address_city, address_state')
    .in('id', propertyIds);
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name, phone')
    .in('id', [...new Set([...ownerIds, ...tenantIds])]);
  if (contactsError) throw new Error(errorMessage(contactsError));

  let brokerRows: BrokerRow[] = [];
  let profileById = new Map<string, { id: string; full_name: string }>();
  if (brokerIds.length > 0) {
    const { data: brokers, error: brokersError } = await supabase
      .from('brokers')
      .select('id, user_id, creci, creci_state')
      .in('id', brokerIds);
    if (brokersError) throw new Error(errorMessage(brokersError));
    brokerRows = (brokers ?? []) as BrokerRow[];
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', brokerRows.map((b) => b.user_id));
    if (profilesError) throw new Error(errorMessage(profilesError));
    profileById = new Map(
      ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [p.id, p]),
    );
  }

  const propertyById = new Map(((properties ?? []) as PropertyRow[]).map((p) => [p.id, p]));
  const contactById = new Map(((contacts ?? []) as ContactRow[]).map((c) => [c.id, c]));
  const brokerById = new Map(brokerRows.map((b) => [b.id, b]));

  return rentals.map((rental) => {
    const property = propertyById.get(rental.property_id);
    const broker = rental.broker_id ? brokerById.get(rental.broker_id) : undefined;
    return {
      ...rental,
      property_code: property?.code ?? '—',
      property_title: property?.title ?? 'Inmueble sin título',
      property_address: propertyAddress(property),
      owner_name: contactById.get(rental.owner_id)?.full_name ?? 'Propietario sin nombre',
      tenant_name: contactById.get(rental.tenant_id)?.full_name ?? 'Inquilino sin nombre',
      broker_name: broker ? (profileById.get(broker.user_id)?.full_name ?? 'Corredor sin nombre') : null,
    };
  });
}

export interface RentalFilters {
  status?: RentalContractStatus;
  ownerId?: string;
  tenantId?: string;
  brokerId?: string;
}

/** Alquileres de la empresa, con propietario, inquilino e inmueble resueltos. */
export async function listRentals(
  companyId: string,
  filters: RentalFilters = {},
): Promise<RentalContractWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('rental_contracts')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.ownerId) query = query.eq('owner_id', filters.ownerId);
  if (filters.tenantId) query = query.eq('tenant_id', filters.tenantId);
  if (filters.brokerId) query = query.eq('broker_id', filters.brokerId);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichRentals((data ?? []) as RentalContract[]);
}

/** Un alquiler con sus relaciones, o null si no existe en esta empresa. */
export async function getRental(
  companyId: string,
  rentalId: string,
): Promise<RentalContractWithRelations | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rental_contracts')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', rentalId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [enriched] = await enrichRentals([data as RentalContract]);
  return enriched;
}

/** Crea un contrato de alquiler (estado inicial según el formulario). */
export async function createRental(
  companyId: string,
  input: RentalContractFormValues,
): Promise<RentalContract> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rental_contracts')
    .insert({
      company_id: companyId,
      property_id: input.property_id,
      owner_id: input.owner_id,
      tenant_id: input.tenant_id,
      broker_id: input.broker_id || null,
      start_date: input.start_date,
      end_date: input.end_date,
      monthly_value: input.monthly_value,
      due_day: input.due_day,
      guarantee_type: input.guarantee_type,
      guarantee_details: input.guarantee_details?.trim() || null,
      admin_commission_percent: input.admin_commission_percent ?? null,
      adjustment_index: input.adjustment_index?.trim() || null,
      adjustment_period_months: input.adjustment_period_months ?? null,
      fine_percent: input.fine_percent ?? null,
      interest_percent_monthly: input.interest_percent_monthly ?? null,
      status: input.status,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RentalContract;
}

/** Cambia el estado de un alquiler (activar, rescindir, cancelar, renovar). */
export async function setRentalStatus(
  rentalId: string,
  status: RentalContractStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('rental_contracts').update({ status }).eq('id', rentalId);
  if (error) throw new Error(errorMessage(error));
}

/** Cargos de un alquiler, del mes más antiguo al más reciente. */
export async function listChargesByRental(
  companyId: string,
  rentalId: string,
): Promise<RentCharge[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_charges')
    .select('*')
    .eq('company_id', companyId)
    .eq('rental_contract_id', rentalId)
    .order('reference_month', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RentCharge[];
}

/** Un cargo, o null si no existe en esta empresa. */
export async function getCharge(
  companyId: string,
  chargeId: string,
): Promise<RentCharge | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_charges')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', chargeId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as RentCharge | null;
}

/**
 * Calendario de vencimientos de un mes (AAAA-MM): todos los cargos de
 * la empresa con ese mes de referencia, ordenados por vencimiento.
 * Es la vista mensual de "quién debe pagar, qué inmueble, cuánto,
 * cuándo y en qué estado".
 */
export async function listChargesByMonth(
  companyId: string,
  referenceMonth: string,
): Promise<RentCharge[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_charges')
    .select('*')
    .eq('company_id', companyId)
    .eq('reference_month', referenceMonth)
    .order('due_date', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RentCharge[];
}

/**
 * Genera el cargo mensual de un alquiler (un cargo por mes; la base
 * impone UNIQUE (rental_contract_id, reference_month)).
 * El valor esperado es el valor mensual del contrato salvo que se
 * indique otro (reajuste o acuerdo). La fecha de vencimiento se calcula
 * con el día de vencimiento del contrato, limitada al último día del mes.
 */
export async function createMonthlyCharge(
  companyId: string,
  rental: RentalContract,
  input: RentChargeFormValues,
): Promise<RentCharge> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_charges')
    .insert({
      company_id: companyId,
      rental_contract_id: rental.id,
      reference_month: input.reference_month,
      due_date: input.due_date,
      expected_value: input.expected_value,
      correction_value: input.correction_value ?? 0,
      discount_value: input.discount_value ?? 0,
      status: 'pending',
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RentCharge;
}

/** Fecha de vencimiento de un mes dado el día de vencimiento del contrato. */
export function dueDateForMonth(referenceMonth: string, dueDay: number): string {
  const [year, month] = referenceMonth.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const day = Math.min(dueDay, lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Pagos de un cargo, del más antiguo al más reciente. */
export async function listPaymentsByCharge(
  companyId: string,
  chargeId: string,
): Promise<RentPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_payments')
    .select('*')
    .eq('company_id', companyId)
    .eq('rent_charge_id', chargeId)
    .order('paid_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RentPayment[];
}

/** Pagos de un alquiler, del más antiguo al más reciente. */
export async function listPaymentsByRental(
  companyId: string,
  rentalId: string,
): Promise<RentPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_payments')
    .select('*')
    .eq('company_id', companyId)
    .eq('rental_contract_id', rentalId)
    .order('paid_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RentPayment[];
}

/** Datos para los desplegables del formulario de alquiler. */
export async function listRentalOptions(companyId: string): Promise<RentalOptions> {
  const supabase = requireSupabase();
  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title, status, rent_price')
    .eq('company_id', companyId)
    .in('purpose', ['rent', 'sale_and_rent', 'administration'])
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
    properties: ((properties ?? []) as RentalOptions['properties']),
    contacts: ((contacts ?? []) as ContactRow[]).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
    })),
    brokers: brokerRows.map((b) => ({
      id: b.id,
      full_name: profileById.get(b.user_id)?.full_name ?? 'Corredor sin nombre',
      creci: b.creci,
      creci_state: b.creci_state,
    })),
  };
}
