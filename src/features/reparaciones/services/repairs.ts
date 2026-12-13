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
 * Serviço de projetos de reparação/investimento (Etapa 9).
 *
 * As consultas unem imóvel, contatos e locação em JavaScript
 * (como em alquileres/services/rentals.ts) em vez de usar
 * embeds do PostgREST, para não depender do nome gerado
 * da chave estrangeira.
 *
 * Fluxo de estados (a interface o mostra em português):
 *   planned (pendente) -> quoted (orçada) -> approved
 *   (aprovada) -> in_progress (em execução) -> done (concluída)
 * "Reembolsada" é um estado DERIVADO: projeto done + acordo de
 * reembolso fully_reimbursed (ver services/totals.ts e o detalhe).
 * As transições inválidas são rejeitadas (ver ALLOWED_TRANSITIONS).
 *
 * Exclusão: não há exclusão física; um projeto é cancelado alterando seu
 * estado. Os itens, orçamentos, pagamentos e acordos são conservados.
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
      property_title: property?.title ?? 'Imóvel sem título',
      property_address: propertyAddress(property),
      owner_name: project.owner_id ? (contactById.get(project.owner_id)?.full_name ?? null) : null,
      rental_label: rental ? `Locação ${rental.start_date} — ${rental.end_date}` : null,
    };
  });
}

/**
 * Transições de estado permitidas. `done` e `cancelled` são
 * terminais; "reembolsada" não é uma transição da base, mas sim o
 * estado derivado de um projeto concluído com seu reembolso completo.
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

/** Projetos da empresa, com imóvel, proprietário e locação resolvidos. */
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

/** Um projeto com suas relações, ou null se não existe nesta empresa. */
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
 * Cria um projeto de reparação ou investimento (estado inicial
 * 'planned'). O valor estimado é o investimento inicial previsto; o
 * valor real (actual_value) é mantido a partir dos pagamentos registrados.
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
 * Aprova o gasto de um projeto: altera o estado para 'approved' e
 * registra quem aprovou, quando e o valor aprovado. Só é possível
 * aprovar um projeto pendente ou orçado; aprovar duas vezes ou
 * aprovar um projeto concluído/cancelado lança um erro.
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
  if (!current) throw new Error('Reparação não encontrada ou não pertence à sua empresa.');
  const project = current as RepairProject;
  if (project.status !== 'planned' && project.status !== 'quoted') {
    throw new Error('Só é possível aprovar um gasto pendente ou orçado.');
  }
  if (approvedValue <= 0) {
    throw new Error('O valor aprovado deve ser maior que 0.');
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
 * Altera o estado de um projeto seguindo a máquina de estados.
 * Rejeita transições não permitidas (p. ex. de 'done' para 'approved').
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
  if (!current) throw new Error('Reparação não encontrada ou não pertence à sua empresa.');
  const project = current as RepairProject;
  if (!isAllowedTransition(project.status, status)) {
    throw new Error(`Não é possível passar de "${project.status}" para "${status}".`);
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

/** Dados para os listas suspensas dos formulários de reparação. */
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
