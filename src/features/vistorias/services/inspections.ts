import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ConfirmationParty,
  Inspection,
  InspectionItem,
  InspectionOptions,
  InspectionStatus,
  InspectionType,
  InspectionWithItems,
  InspectionWithRelations,
} from '../types';
import type { InspectionFormValues, InspectionItemFormValues } from '../validation';
import { uploadPhotoForNewItem } from './photos';

/**
 * Servicio de vistorias (Etapa 8).
 *
 * Las consultas unen inmueble, alquiler e inspector en JavaScript (como
 * en alquileres/services/rentals.ts) en lugar de usar incrustaciones de
 * PostgREST, para no depender del nombre generado de la clave foránea.
 *
 * Borrado: no hay borrado físico; una vistoria se cancela cambiando su
 * estado. Los ítems se conservan (solo se borran en cascada si se
 * borra la vistoria, según el modelo §9.2).
 *
 * Fotos: los archivos pendientes de un ítem se suben al guardar el
 * formulario (ver saveInspectionWithItems). Si Storage no está
 * disponible, la ruta queda como `pendiente/<archivo>` (ver
 * services/photos.ts).
 */

interface PropertyRow {
  id: string;
  code: string;
  title: string;
}

interface ContactRow {
  id: string;
  full_name: string;
}

interface ProfileRow {
  id: string;
  full_name: string;
}

async function enrichInspections(
  inspections: Inspection[],
): Promise<InspectionWithRelations[]> {
  const supabase = requireSupabase();
  const propertyIds = [...new Set(inspections.map((i) => i.property_id))];
  const rentalIds = [...new Set(inspections.map((i) => i.rental_contract_id).filter((id): id is string => id !== null))];
  const inspectorIds = [...new Set(inspections.map((i) => i.inspector_id).filter((id): id is string => id !== null))];

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title')
    .in('id', propertyIds);
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  let rentalById = new Map<string, { id: string; property_id: string; tenant_id: string }>();
  let tenantById = new Map<string, ContactRow>();
  if (rentalIds.length > 0) {
    const { data: rentals, error: rentalsError } = await supabase
      .from('rental_contracts')
      .select('id, property_id, tenant_id')
      .in('id', rentalIds);
    if (rentalsError) throw new Error(errorMessage(rentalsError));
    const rentalRows = (rentals ?? []) as Array<{ id: string; property_id: string; tenant_id: string }>;
    rentalById = new Map(rentalRows.map((r) => [r.id, r]));
    const tenantIds = [...new Set(rentalRows.map((r) => r.tenant_id))];
    const { data: tenants, error: tenantsError } = await supabase
      .from('contacts')
      .select('id, full_name')
      .in('id', tenantIds);
    if (tenantsError) throw new Error(errorMessage(tenantsError));
    tenantById = new Map(((tenants ?? []) as ContactRow[]).map((c) => [c.id, c]));
  }

  let profileById = new Map<string, ProfileRow>();
  if (inspectorIds.length > 0) {
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', inspectorIds);
    if (profilesError) throw new Error(errorMessage(profilesError));
    profileById = new Map(
      ((profiles ?? []) as ProfileRow[]).map((p) => [p.id, p]),
    );
  }

  const propertyById = new Map(((properties ?? []) as PropertyRow[]).map((p) => [p.id, p]));

  return inspections.map((inspection) => {
    const property = propertyById.get(inspection.property_id);
    const rental = inspection.rental_contract_id
      ? rentalById.get(inspection.rental_contract_id)
      : undefined;
    const rentalTenant = rental ? tenantById.get(rental.tenant_id)?.full_name : undefined;
    return {
      ...inspection,
      property_code: property?.code ?? '—',
      property_title: property?.title ?? 'Inmueble sin título',
      rental_label: rental
        ? `${property?.code ?? 'Inmueble'}${rentalTenant ? ` · ${rentalTenant}` : ''}`
        : null,
      inspector_name: inspection.inspector_id
        ? (profileById.get(inspection.inspector_id)?.full_name ?? 'Inspector sin nombre')
        : null,
    };
  });
}

export interface InspectionFilters {
  type?: InspectionType;
  status?: InspectionStatus;
  rentalContractId?: string;
}

/** Vistorias de la empresa, de la más reciente a la más antigua. */
export async function listInspections(
  companyId: string,
  filters: InspectionFilters = {},
): Promise<InspectionWithRelations[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('inspections')
    .select('*')
    .eq('company_id', companyId)
    .order('inspection_date', { ascending: false });
  if (filters.type) query = query.eq('type', filters.type);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.rentalContractId) query = query.eq('rental_contract_id', filters.rentalContractId);

  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return enrichInspections((data ?? []) as Inspection[]);
}

/** Una vistoria, o null si no existe en esta empresa. */
export async function getInspection(
  companyId: string,
  inspectionId: string,
): Promise<Inspection | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('inspections')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', inspectionId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as Inspection | null;
}

/** Ítems de una vistoria, en el orden en que se registraron. */
export async function listInspectionItems(
  companyId: string,
  inspectionId: string,
): Promise<InspectionItem[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('inspection_items')
    .select('*')
    .eq('company_id', companyId)
    .eq('inspection_id', inspectionId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as InspectionItem[];
}

/** Una vistoria con sus ítems, o null si no existe en esta empresa. */
export async function getInspectionWithItems(
  companyId: string,
  inspectionId: string,
): Promise<InspectionWithItems | null> {
  const inspection = await getInspection(companyId, inspectionId);
  if (!inspection) return null;
  const items = await listInspectionItems(companyId, inspectionId);
  return { ...inspection, items };
}

/** Vistorias de un alquiler, de la más antigua a la más reciente. */
export async function listInspectionsByRental(
  companyId: string,
  rentalContractId: string,
): Promise<InspectionWithRelations[]> {
  return listInspections(companyId, { rentalContractId });
}

/**
 * La vistoria del tipo opuesto (entrada ↔ salida) del mismo alquiler,
 * o null si no existe. La comparación se hace entre estas dos.
 */
export async function findCounterpartInspection(
  companyId: string,
  inspection: Inspection,
): Promise<Inspection | null> {
  if (!inspection.rental_contract_id) return null;
  const counterpartType: InspectionType = inspection.type === 'entry' ? 'exit' : 'entry';
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('inspections')
    .select('*')
    .eq('company_id', companyId)
    .eq('rental_contract_id', inspection.rental_contract_id)
    .eq('type', counterpartType)
    .order('inspection_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as Inspection | null;
}

/** Crea la cabecera de una vistoria (sin ítems). */
export async function createInspection(
  companyId: string,
  input: InspectionFormValues,
): Promise<Inspection> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('inspections')
    .insert({
      company_id: companyId,
      property_id: input.property_id,
      rental_contract_id: input.rental_contract_id || null,
      type: input.type,
      inspector_id: input.inspector_id || null,
      inspection_date: new Date(input.inspection_date).toISOString(),
      status: input.status,
      general_notes: input.general_notes?.trim() || null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Inspection;
}

/** Actualiza la cabecera de una vistoria (sin tocar sus ítems). */
export async function updateInspection(
  companyId: string,
  inspectionId: string,
  input: InspectionFormValues,
): Promise<Inspection> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('inspections')
    .update({
      property_id: input.property_id,
      rental_contract_id: input.rental_contract_id || null,
      type: input.type,
      inspector_id: input.inspector_id || null,
      inspection_date: new Date(input.inspection_date).toISOString(),
      status: input.status,
      general_notes: input.general_notes?.trim() || null,
    })
    .eq('company_id', companyId)
    .eq('id', inspectionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Inspection;
}

/**
 * Guarda los ítems de una vistoria: actualiza los que ya tienen id,
 * inserta los nuevos y borra los que ya no están en la lista. Antes de
 * insertar/actualizar, sube los archivos pendientes de cada ítem (las
 * rutas que devuelve se añaden a las ya guardadas).
 */
export async function saveInspectionItems(
  companyId: string,
  inspectionId: string,
  items: InspectionItemFormValues[],
  pendingFilesByIndex: Map<number, File[]>,
): Promise<InspectionItem[]> {
  const supabase = requireSupabase();
  const saved: InspectionItem[] = [];
  const keptIds = new Set<string>();

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const pendingFiles = pendingFilesByIndex.get(index) ?? [];
    const newPaths: string[] = [];
    for (const file of pendingFiles) {
      const { storagePath } = await uploadPhotoForNewItem(companyId, inspectionId, file);
      newPaths.push(storagePath);
    }
    const photoPaths = [...(item.photo_storage_paths ?? []), ...newPaths];
    const payload = {
      company_id: companyId,
      inspection_id: inspectionId,
      room: item.room.trim(),
      element: item.element.trim(),
      condition: item.condition,
      description: item.description?.trim() || null,
      comparison_note: item.comparison_note?.trim() || null,
      photo_storage_paths: photoPaths,
    };

    if (item.id) {
      const { data, error } = await supabase
        .from('inspection_items')
        .update(payload)
        .eq('company_id', companyId)
        .eq('id', item.id)
        .select()
        .single();
      if (error) throw new Error(errorMessage(error));
      keptIds.add(item.id);
      saved.push(data as InspectionItem);
    } else {
      const { data, error } = await supabase
        .from('inspection_items')
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error(errorMessage(error));
      saved.push(data as InspectionItem);
    }
  }

  // Borra los ítems que se quitaron del checklist en el formulario.
  const existing = await listInspectionItems(companyId, inspectionId);
  for (const oldItem of existing) {
    if (!keptIds.has(oldItem.id) && !saved.some((item) => item.id === oldItem.id)) {
      const { error } = await supabase
        .from('inspection_items')
        .delete()
        .eq('company_id', companyId)
        .eq('id', oldItem.id);
      if (error) throw new Error(errorMessage(error));
    }
  }

  return saved;
}

/** Cambia el estado de una vistoria (programar, iniciar, realizar, cancelar). */
export async function setInspectionStatus(
  companyId: string,
  inspectionId: string,
  status: InspectionStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('inspections')
    .update({ status })
    .eq('company_id', companyId)
    .eq('id', inspectionId);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Guarda la nota de revisión humana de un ítem de salida (clasificación
 * de la diferencia respecto a la entrada). Solo la escribe una persona;
 * la plataforma nunca la genera sola.
 */
export async function updateItemComparisonNote(
  companyId: string,
  itemId: string,
  note: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('inspection_items')
    .update({ comparison_note: note?.trim() || null })
    .eq('company_id', companyId)
    .eq('id', itemId);
  if (error) throw new Error(errorMessage(error));
}

const CONFIRMATION_COLUMNS: Record<
  ConfirmationParty,
  { name: keyof Inspection; at: keyof Inspection }
> = {
  owner: { name: 'confirmed_by_owner_name', at: 'confirmed_by_owner_at' },
  tenant: { name: 'confirmed_by_tenant_name', at: 'confirmed_by_tenant_at' },
  inspector: { name: 'confirmed_by_inspector_name', at: 'confirmed_by_inspector_at' },
};

/**
 * Registra la confirmación de una parte (quién confirma y cuándo).
 * Solo se puede confirmar una vistoria realizada; la confirmación no
 * se puede deshacer desde la interfaz (queda registrada con fecha).
 */
export async function confirmInspection(
  companyId: string,
  inspectionId: string,
  party: ConfirmationParty,
  name: string,
): Promise<Inspection> {
  const supabase = requireSupabase();
  const columns = CONFIRMATION_COLUMNS[party];
  const { data, error } = await supabase
    .from('inspections')
    .update({
      [columns.name]: name.trim(),
      [columns.at]: new Date().toISOString(),
    })
    .eq('company_id', companyId)
    .eq('id', inspectionId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as Inspection;
}

/** Datos para los desplegables del formulario de vistoria. */
export async function listInspectionOptions(companyId: string): Promise<InspectionOptions> {
  const supabase = requireSupabase();
  const { data: rentals, error: rentalsError } = await supabase
    .from('rental_contracts')
    .select('id, property_id, tenant_id, status')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (rentalsError) throw new Error(errorMessage(rentalsError));

  const { data: properties, error: propertiesError } = await supabase
    .from('properties')
    .select('id, code, title')
    .eq('company_id', companyId)
    .order('title');
  if (propertiesError) throw new Error(errorMessage(propertiesError));

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select('id, full_name')
    .eq('company_id', companyId)
    .order('full_name');
  if (contactsError) throw new Error(errorMessage(contactsError));

  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('company_id', companyId)
    .order('full_name');
  if (profilesError) throw new Error(errorMessage(profilesError));

  const propertyById = new Map(
    ((properties ?? []) as PropertyRow[]).map((p) => [p.id, p]),
  );
  const contactById = new Map(((contacts ?? []) as ContactRow[]).map((c) => [c.id, c]));

  const rentalRows = ((rentals ?? []) as Array<{ id: string; property_id: string; status: string; tenant_id: string }>);
  return {
    rentals: rentalRows.map((r) => {
      const property = propertyById.get(r.property_id);
      return {
        id: r.id,
        property_id: r.property_id,
        property_code: property?.code ?? '—',
        property_title: property?.title ?? 'Inmueble sin título',
        tenant_name: contactById.get(r.tenant_id)?.full_name ?? '',
        status: r.status,
      };
    }),
    properties: ((properties ?? []) as PropertyRow[]).map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
    })),
    inspectors: ((profiles ?? []) as ProfileRow[]).map((p) => ({
      id: p.id,
      full_name: p.full_name,
    })),
  };
}
