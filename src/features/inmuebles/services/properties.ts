import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  generatePropertyCode,
  type BrokerUser,
  type ContactSummary,
  type Property,
  type PropertyFilters,
  type PropertyHistory,
  type PropertyHistoryEventType,
  type PropertyStatus,
} from '../types';

/**
 * Servicio de inmuebles (Etapa 4).
 *
 * Toda la lectura/escritura pasa por PostgREST + RLS: un usuario solo ve
 * y modifica inmuebles de su propia empresa (políticas `*_tenant_isolation`
 * de las migraciones 001/004). Los cambios de estado y de precio quedan
 * registrados en `property_history` (§5.3 del modelo).
 *
 * Los borradores sin propietario se permiten (captación en curso), pero
 * una captación activa exige propietario (lo valida el servicio de
 * captaciones y el plan de ejecución, Etapa 4).
 */

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------

/** Tipo mínimo del constructor de consultas de Supabase que usa este módulo. */
export interface PropertyQueryBuilder {
  eq: (column: string, value: unknown) => PropertyQueryBuilder;
  ilike: (column: string, value: string) => PropertyQueryBuilder;
  gte: (column: string, value: unknown) => PropertyQueryBuilder;
  lte: (column: string, value: unknown) => PropertyQueryBuilder;
  or: (filters: string) => PropertyQueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => PropertyQueryBuilder;
}

/**
 * Aplica los filtros de búsqueda avanzada a una consulta de `properties`.
 * El rango de valor se aplica a venta y a alquiler a la vez (un inmueble
 * puede tener ambos precios): basta con que uno de los dos esté en rango.
 * Función pura y testeable: recibe el constructor y lo devuelve encadenado.
 */
export function applyPropertyFilters(
  query: PropertyQueryBuilder,
  filters: PropertyFilters,
): PropertyQueryBuilder {
  let q = query;
  if (filters.search) q = q.ilike('title', `%${filters.search}%`);
  if (filters.type) q = q.eq('type', filters.type);
  if (filters.purpose) q = q.eq('purpose', filters.purpose);
  if (filters.status) q = q.eq('status', filters.status);
  if (filters.neighborhood) q = q.ilike('address_neighborhood', `%${filters.neighborhood}%`);
  if (filters.city) q = q.ilike('address_city', `%${filters.city}%`);
  if (filters.minValue !== undefined) {
    q = q.or(`sale_price.gte.${filters.minValue},rent_price.gte.${filters.minValue}`);
  }
  if (filters.maxValue !== undefined) {
    q = q.or(`sale_price.lte.${filters.maxValue},rent_price.lte.${filters.maxValue}`);
  }
  return q.order('updated_at', { ascending: false });
}

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

export async function listProperties(
  companyId: string,
  filters: PropertyFilters = {},
): Promise<Property[]> {
  const supabase = requireSupabase();
  const base = supabase.from('properties').select('*').eq('company_id', companyId);
  const query = applyPropertyFilters(base as unknown as PropertyQueryBuilder, filters);
  const { data, error } = await (query as unknown as Promise<{
    data: Property[] | null;
    error: unknown;
  }>);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Property[];
}

export async function getProperty(companyId: string, propertyId: string): Promise<Property | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', propertyId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data as Property | null;
}

/** Contactos de la empresa para el selector de propietario. */
export async function listOwners(companyId: string): Promise<ContactSummary[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select('id, full_name, email, phone, type, status')
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .order('full_name', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactSummary[];
}

/** Usuarios de la empresa con el rol `corredor` (ver nota en types.ts). */
export async function listBrokerUsers(companyId: string): Promise<BrokerUser[]> {
  const supabase = requireSupabase();
  const { data: assignments, error: assignmentsError } = await supabase
    .from('user_roles')
    .select('user_id, roles!inner(name)')
    .eq('company_id', companyId)
    .eq('roles.name', 'corredor');
  if (assignmentsError) throw new Error(errorMessage(assignmentsError));
  const userIds = [...new Set((assignments ?? []).map((a) => (a as { user_id: string }).user_id))];
  if (userIds.length === 0) return [];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('company_id', companyId)
    .in('id', userIds)
    .order('full_name', { ascending: true });
  if (profilesError) throw new Error(errorMessage(profilesError));
  return (profiles ?? []) as BrokerUser[];
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

export interface CreatePropertyInput {
  code?: string;
  title: string;
  description?: string | null;
  type: Property['type'];
  purpose: Property['purpose'];
  status?: PropertyStatus;
  condition?: Property['condition'];
  owner_id?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip_code?: string | null;
  registration_number?: string | null;
  iptu_number?: string | null;
  iptu_value?: number | null;
  total_area_m2?: number | null;
  built_area_m2?: number | null;
  bedrooms?: number;
  suites?: number;
  bathrooms?: number;
  garages?: number;
  features?: Property['features'];
  sale_price?: number | null;
  rent_price?: number | null;
  condo_fee?: number | null;
  negotiation_terms?: Property['negotiation_terms'];
}

export type UpdatePropertyInput = Partial<CreatePropertyInput>;

export async function createProperty(
  companyId: string,
  input: CreatePropertyInput,
): Promise<Property> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .insert({
      company_id: companyId,
      code: input.code?.trim() || generatePropertyCode(input.type),
      title: input.title.trim(),
      description: input.description?.trim() || null,
      type: input.type,
      purpose: input.purpose,
      status: input.status ?? 'capture',
      condition: input.condition ?? null,
      owner_id: input.owner_id || null,
      address_street: input.address_street?.trim() || null,
      address_number: input.address_number?.trim() || null,
      address_complement: input.address_complement?.trim() || null,
      address_neighborhood: input.address_neighborhood?.trim() || null,
      address_city: input.address_city?.trim() || 'Campo Grande',
      address_state: input.address_state?.trim() || 'MS',
      address_zip_code: input.address_zip_code?.trim() || null,
      registration_number: input.registration_number?.trim() || null,
      iptu_number: input.iptu_number?.trim() || null,
      iptu_value: input.iptu_value ?? null,
      total_area_m2: input.total_area_m2 ?? null,
      built_area_m2: input.built_area_m2 ?? null,
      bedrooms: input.bedrooms ?? 0,
      suites: input.suites ?? 0,
      bathrooms: input.bathrooms ?? 0,
      garages: input.garages ?? 0,
      features: input.features ?? {},
      sale_price: input.sale_price ?? null,
      rent_price: input.rent_price ?? null,
      condo_fee: input.condo_fee ?? null,
      negotiation_terms: input.negotiation_terms ?? {},
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Property;
}

export async function updateProperty(
  companyId: string,
  propertyId: string,
  input: UpdatePropertyInput,
  actorId?: string,
): Promise<Property> {
  const supabase = requireSupabase();
  const current = await getProperty(companyId, propertyId);
  if (!current) throw new Error('Inmueble no encontrado.');

  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    patch[key] = typeof value === 'string' ? value.trim() || null : value;
  }
  if (Object.keys(patch).length === 0) return current;

  const { data, error } = await supabase
    .from('properties')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', propertyId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  const updated = data as Property;

  // Historial: cambio de precio y de propietario (el de estado va por
  // changePropertyStatus, que ya registra su propio evento).
  await recordPriceChangeIfNeeded(companyId, propertyId, current, updated, actorId);
  if (input.owner_id !== undefined && input.owner_id !== current.owner_id) {
    await addHistoryEvent(companyId, propertyId, {
      event_type: 'owner_change',
      description: 'Propietario del inmueble actualizado.',
      old_value: current.owner_id,
      new_value: updated.owner_id,
      user_id: actorId ?? null,
    });
  }
  return updated;
}

async function recordPriceChangeIfNeeded(
  companyId: string,
  propertyId: string,
  before: Property,
  after: Property,
  actorId?: string,
): Promise<void> {
  const changes: string[] = [];
  if (before.sale_price !== after.sale_price) {
    changes.push(`venta: ${formatMoney(before.sale_price)} → ${formatMoney(after.sale_price)}`);
  }
  if (before.rent_price !== after.rent_price) {
    changes.push(`alquiler: ${formatMoney(before.rent_price)} → ${formatMoney(after.rent_price)}`);
  }
  if (changes.length === 0) return;
  await addHistoryEvent(companyId, propertyId, {
    event_type: 'price_change',
    description: `Precio actualizado (${changes.join('; ')}).`,
    old_value: `venta=${formatMoney(before.sale_price)}; alquiler=${formatMoney(before.rent_price)}`,
    new_value: `venta=${formatMoney(after.sale_price)}; alquiler=${formatMoney(after.rent_price)}`,
    user_id: actorId ?? null,
  });
}

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

/**
 * Cambia el estado del inmueble y registra el cambio en el historial.
 * Archivar es el borrado lógico: no hay borrado físico de inmuebles.
 */
export async function changePropertyStatus(
  companyId: string,
  propertyId: string,
  newStatus: PropertyStatus,
  actorId?: string,
): Promise<Property> {
  const supabase = requireSupabase();
  const current = await getProperty(companyId, propertyId);
  if (!current) throw new Error('Inmueble no encontrado.');
  if (current.status === newStatus) return current;

  const { data, error } = await supabase
    .from('properties')
    .update({ status: newStatus })
    .eq('company_id', companyId)
    .eq('id', propertyId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));

  await addHistoryEvent(companyId, propertyId, {
    event_type: 'status_change',
    description: `Estado cambiado de "${current.status}" a "${newStatus}".`,
    old_value: current.status,
    new_value: newStatus,
    user_id: actorId ?? null,
  });
  return data as Property;
}

// ---------------------------------------------------------------------------
// Historial
// ---------------------------------------------------------------------------

export interface HistoryEventInput {
  event_type: PropertyHistoryEventType;
  description: string;
  old_value?: string | null;
  new_value?: string | null;
  user_id?: string | null;
}

export async function addHistoryEvent(
  companyId: string,
  propertyId: string,
  input: HistoryEventInput,
): Promise<PropertyHistory> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('property_history')
    .insert({
      company_id: companyId,
      property_id: propertyId,
      user_id: input.user_id ?? null,
      event_type: input.event_type,
      description: input.description,
      old_value: input.old_value ?? null,
      new_value: input.new_value ?? null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as PropertyHistory;
}

export async function listPropertyHistory(
  companyId: string,
  propertyId: string,
): Promise<PropertyHistory[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('property_history')
    .select('*')
    .eq('company_id', companyId)
    .eq('property_id', propertyId)
    .order('occurred_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as PropertyHistory[];
}
