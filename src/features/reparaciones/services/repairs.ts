import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  RepairOptions,
  RepairProject,
  RepairProjectWithRelations,
  RepairStatus,
} from '../types';
import type { RepairProjectFormValues } from '../validation';

/**
 * Servicio de proyectos de reparación/inversión (Etapa 9).
 *
 * Las consultas unen inmueble, contactos y alquiler en JavaScript
 * (como en alquileres/services/rentals.ts) en lugar de usar
 * incrustaciones de PostgREST, para no depender del nombre generado
 * de la clave foránea.
 *
 * Flujo de estados (la interfaz lo muestra en español):
 *   planned (pendiente) -> quoted (presupuestada) -> approved
 *   (aprobada) -> in_progress (en ejecución) -> done (concluida)
 * "Reembolsada" es un estado DERIVADO: proyecto done + acuerdo de
 * reembolso fully_reimbursed (ver services/totals.ts y el detalle).
 * Las transiciones inválidas se rechazan (ver ALLOWED_TRANSITIONS).
 *
 * Borrado: no hay borrado físico; un proyecto se cancela cambiando su
 * estado. Los ítems, presupuestos, pagos y acuerdos se conservan.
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

interface RentalRow {
  id: string;
  property_id: string;
  start_date: string;
  end_date: string;
  monthly_value: number;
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

async function enrichProjects(projects: RepairProject[]): Promise<RepairProjectWithRelations[]> {
  const supabase = requireSupabase();
  const propertyIds = [...new Set(projects.map((p) => p.property_id))];
  const ownerIds = [
    ...new Set(projects.map((p) => p.owner_id).filter((id): id is string => id !== null)),
  ];
  const rentalIds = [
    ...new Set(projects.map((p) => p.rental_contract_id).filter((id): id is string => id !== null)),
  ];

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select(
      'id, code, title, address_street, address_number, address_neighborhood, address_city, address_state',
    )
    .in('id', propertyIds);
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  let contactById = new Map<string, ContactRow>();
  if (ownerIds.length > 0) {
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('id, full_name, phone')
      .in('id', ownerIds);
    if (contactsError) throw new Error(errorMessage(contactsError));
    contactById = new Map(((contacts ?? []) as ContactRow[]).map((c) => [c.id, c]));
  }

  let rentalById = new Map<string, RentalRow>();
  if (rentalIds.length > 0) {
    const { data: rentals, error: rentalsError } = await supabase
      .from('rental_contracts')
      .select('id, property_id, start_date, end_date, monthly_value')
      .in('id', rentalIds);
    if (rentalsError) throw new Error(errorMessage(rentalsError));
    rentalById = new Map(((rentals ?? []) as RentalRow[]).map((r) => [r.id, r]));
  }

  const propertyById = new Map(((properties ?? []) as PropertyRow[]).map((p) => [p.id, p]));

  return projects.map((project) => {
    const property = propertyById.get(project.property_id);
    const rental = project.rental_contract_id
      ? rentalById.get(project.rental_contract_id)
      : undefined;
    return {
      ...project,
      property_code: property?.code ?? '—',
      property_title: property?.title ?? 'Inmueble sin título',
      property_address: propertyAddress(property),
      owner_name: project.owner_id ? (contactById.get(project.owner_id)?.full_name ?? null) : null,
      rental_label: rental ? `Alquiler ${rental.start_date} — ${rental.end_date}` : null,
    };
  });
}

/**
 * Transiciones de estado permitidas. `done` y `cancelled` son
 * terminales; "reembolsada" no es una transición de la base, sino el
 * estado derivado de un proyecto concluido con su reembolso completo.
 */
export const ALLOWED_TRANSITIONS: Record<RepairStatus, RepairStatus[]> = {
  planned: ['quoted', 'approved', 'cancelled'],
  quoted: ['approved', 'cancelled'],
  approved: ['in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

export function isAllowedTransition(from: RepairStatus, to: RepairStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export interface RepairFilters {
  status?: RepairStatus;
  kind?: 'repair' | 'investment';
  propertyId?: string;
}

/** Proyectos de la empresa, con inmueble, propietario y alquiler resueltos. */
export async function listRepairs(
  companyId: string,
  filters: RepairFilters = {},
): Promise<RepairProjectWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('repair_projects')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.kind) query = query.eq('kind', filters.kind);
  if (filters.propertyId) query = query.eq('property_id', filters.propertyId);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichProjects((data ?? []) as RepairProject[]);
}

/** Un proyecto con sus relaciones, o null si no existe en esta empresa. */
export async function getRepair(
  companyId: string,
  repairId: string,
): Promise<RepairProjectWithRelations | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_projects')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', repairId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [enriched] = await enrichProjects([data as RepairProject]);
  return enriched;
}

/**
 * Crea un proyecto de reparación o inversión (estado inicial
 * 'planned'). El valor estimado es la inversión inicial prevista; el
 * valor real (actual_value) se mantiene desde los pagos registrados.
 */
export async function createRepair(
  companyId: string,
  input: RepairProjectFormValues,
  createdBy: string | null,
): Promise<RepairProject> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_projects')
    .insert({
      company_id: companyId,
      property_id: input.property_id,
      owner_id: input.owner_id || null,
      rental_contract_id: input.rental_contract_id || null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      kind: input.kind,
      status: 'planned',
      estimated_value: input.estimated_value ?? null,
      actual_value: null,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      created_by: createdBy,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RepairProject;
}

/**
 * Aprueba el gasto de un proyecto: cambia el estado a 'approved' y
 * registra quién aprobó, cuándo y el monto aprobado. Solo se puede
 * aprobar un proyecto pendiente o presupuestado; aprobar dos veces o
 * aprobar un proyecto concluido/cancelado lanza un error.
 */
export async function approveRepair(
  companyId: string,
  repairId: string,
  approverId: string,
  approvedValue: number,
): Promise<RepairProject> {
  const supabase = requireSupabase();
  const { data: current, error: readError } = await supabase
    .from('repair_projects')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', repairId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Reparación no encontrada o no pertenece a tu empresa.');
  const project = current as RepairProject;
  if (project.status !== 'planned' && project.status !== 'quoted') {
    throw new Error('Solo se puede aprobar un gasto pendiente o presupuestado.');
  }
  if (approvedValue <= 0) {
    throw new Error('El valor aprobado debe ser mayor que 0.');
  }

  const { data, error } = await supabase
    .from('repair_projects')
    .update({
      status: 'approved',
      approved_by: approverId,
      approved_at: new Date().toISOString(),
      approved_value: approvedValue,
    })
    .eq('company_id', companyId)
    .eq('id', repairId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RepairProject;
}

/**
 * Cambia el estado de un proyecto siguiendo la máquina de estados.
 * Rechaza transiciones no permitidas (p. ej. de 'done' a 'approved').
 */
export async function setRepairStatus(
  companyId: string,
  repairId: string,
  status: RepairStatus,
): Promise<RepairProject> {
  const supabase = requireSupabase();
  const { data: current, error: readError } = await supabase
    .from('repair_projects')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', repairId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Reparación no encontrada o no pertenece a tu empresa.');
  const project = current as RepairProject;
  if (!isAllowedTransition(project.status, status)) {
    throw new Error(`No se puede pasar de "${project.status}" a "${status}".`);
  }

  const { data, error } = await supabase
    .from('repair_projects')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', repairId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RepairProject;
}

/** Datos para los desplegables de los formularios de reparación. */
export async function listRepairOptions(companyId: string): Promise<RepairOptions> {
  const supabase = requireSupabase();
  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title, status')
    .eq('company_id', companyId)
    .order('title');
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name, phone')
    .eq('company_id', companyId)
    .order('full_name');
  if (contactsError) throw new Error(errorMessage(contactsError));

  const { data: rentals, error: rentalsError } = await supabase
    .from('rental_contracts')
    .select('id, property_id, start_date, end_date, monthly_value')
    .eq('company_id', companyId)
    .order('start_date', { ascending: false });
  if (rentalsError) throw new Error(errorMessage(rentalsError));

  return {
    properties: (properties ?? []) as RepairOptions['properties'],
    contacts: ((contacts ?? []) as ContactRow[]).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
    })),
    rentals: ((rentals ?? []) as RentalRow[]).map((r) => ({
      id: r.id,
      property_id: r.property_id,
      label: `${r.start_date} — ${r.end_date}`,
    })),
  };
}
