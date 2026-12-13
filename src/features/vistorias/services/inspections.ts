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
 * Serviço de vistorias (Etapa 8).
 *
 * As consultas unem imóvel, locação e inspetor em JavaScript (como
 * em alquileres/services/rentals.ts) em vez de usar embeds do
 * PostgREST, para não depender do nome gerado da chave estrangeira.
 *
 * Exclusão: não há exclusão física; uma vistoria é cancelada alterando seu
 * estado. Os itens são conservados (só são excluídos em cascada se a
 * vistoria for excluída, segundo o modelo §9.2).
 *
 * Fotos: os arquivos pendentes de um item são enviados ao salvar o
 * formulário (ver saveInspectionWithItems). Se Storage não está
 * disponível, o caminho fica como `pendiente/<arquivo>` (ver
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
      property_title: property?.title ?? 'Imóvel sem título',
      rental_label: rental
        ? `${property?.code ?? 'Imóvel'}${rentalTenant ? ` · ${rentalTenant}` : ''}`
        : null,
      inspector_name: inspection.inspector_id
        ? (profileById.get(inspection.inspector_id)?.full_name ?? 'Inspetor sem nome')
        : null,
    };
  });
}

export interface InspectionFilters {
  type?: InspectionType;
  status?: InspectionStatus;
  rentalContractId?: string;
}

/** Vistorias da empresa, da mais recente à mais antiga. */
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

/** Uma vistoria, ou null se não existe nesta empresa. */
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

/** Itens de uma vistoria, na ordem em que foram registrados. */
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

/** Uma vistoria com seus itens, ou null se não existe nesta empresa. */
export async function getInspectionWithItems(
  companyId: string,
  inspectionId: string,
): Promise<InspectionWithItems | null> {
  const inspection = await getInspection(companyId, inspectionId);
  if (!inspection) return null;
  const items = await listInspectionItems(companyId, inspectionId);
  return { ...inspection, items };
}

/** Vistorias de uma locação, da mais antiga à mais recente. */
export async function listInspectionsByRental(
  companyId: string,
  rentalContractId: string,
): Promise<InspectionWithRelations[]> {
  return listInspections(companyId, { rentalContractId });
}

/**
 * A vistoria do tipo oposto (entrada ↔ saída) da mesma locação,
 * ou null se não existe. A comparação é feita entre essas duas.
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

/** Cria a cabeçalho de uma vistoria (sem itens). */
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

/** Atualiza a cabeçalho de uma vistoria (sem tocar seus itens). */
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
 * Salva os itens de uma vistoria: atualiza os que já têm id,
 * insere os novos e exclui os que já não estão na lista. Antes de
 * inserir/atualizar, envia os arquivos pendentes de cada item (os
 * caminhos retornados são adicionados aos já salvos).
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

  // Exclui os itens que foram removidos do checklist no formulário.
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

/** Altera o estado de uma vistoria (programar, iniciar, realizar, cancelar). */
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
 * Salva a nota de revisão humana de um item de saída (classificação
 * da diferença em relação à entrada). Só é escrita por uma pessoa;
 * a plataforma nunca a gera sozinha.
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
 * Registra a confirmação de uma parte (quem confirma e quando).
 * Só é possível confirmar uma vistoria realizada; a confirmação não
 * pode ser desfeita pela interface (fica registrada com data).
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

/** Dados para os listas suspensas do formulário de vistoria. */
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
        property_title: property?.title ?? 'Imóvel sem título',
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
