import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  BrokerOption,
  CommissionParticipant,
  CommissionStatus,
  ContactOption,
  DimobRecord,
  FunnelContact,
  FunnelOperation,
  OperationType,
  PartnerCompany,
  PartnerKind,
  PropertyOption,
  RegularizationCase,
  RegularizationHistoryEntry,
  RegularizationStage,
  RodizioAssignment,
  RodizioConfig,
  SalesOperation,
} from '../types';
import {
  computeCommission,
  computeParticipants,
  pickNextBroker,
  type DimobDraft,
  type DimobRentalContract,
  type ParticipantInput,
} from './calc';

/**
 * Serviços do módulo de operações (migração 018). Tudo passa por RLS
 * (company_id). Percentuais/valores vêm sempre do usuário — nenhum
 * default financeiro é aplicado aqui.
 *
 * DIMOB: este serviço só consolida e registra; a transmissão oficial é
 * externa (programa da Receita). `transmitted_at` só é gravado quando o
 * usuário registra manualmente que transmitiu, com a nota do recibo.
 */

function num(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

// ---------------------------------------------------------------------------
// Opções para selects
// ---------------------------------------------------------------------------

export async function listContactOptions(companyId: string): Promise<ContactOption[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select('id, full_name, cpf, cnpj')
    .eq('company_id', companyId)
    .order('full_name')
    .limit(1000);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactOption[];
}

export async function listPropertyOptions(companyId: string): Promise<PropertyOption[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('properties')
    .select('id, code, title, commercial_code, partner_company_id, sale_price, rent_price, status')
    .eq('company_id', companyId)
    .order('code')
    .limit(1000);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: row.id as string,
    code: row.code as string,
    title: row.title as string,
    commercial_code: (row.commercial_code as string | null) ?? null,
    partner_company_id: (row.partner_company_id as string | null) ?? null,
    sale_price: num(row.sale_price),
    rent_price: num(row.rent_price),
    status: row.status as string,
  }));
}

export async function listBrokerOptions(companyId: string): Promise<BrokerOption[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('brokers')
    .select('id, user_id, creci, status')
    .eq('company_id', companyId)
    .order('created_at');
  if (error) throw new Error(errorMessage(error));
  const brokers = (data ?? []) as Array<{
    id: string;
    user_id: string;
    creci: string;
    status: string;
  }>;
  if (brokers.length === 0) return [];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', brokers.map((b) => b.user_id));
  if (profilesError) throw new Error(errorMessage(profilesError));
  const nameById = new Map(
    ((profiles ?? []) as Array<{ id: string; full_name: string }>).map((p) => [
      p.id,
      p.full_name,
    ]),
  );
  return brokers.map((broker) => ({
    id: broker.id,
    full_name: nameById.get(broker.user_id) ?? 'Usuário sem perfil',
    creci: broker.creci,
    status: broker.status,
  }));
}

// ---------------------------------------------------------------------------
// Empresas associadas
// ---------------------------------------------------------------------------

export interface PartnerInput {
  kind: PartnerKind;
  name: string;
  cnpj?: string;
  address?: string;
  contactName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  partnershipTerms?: string;
  commissionPercent?: number | null;
  isActive?: boolean;
}

function partnerToRow(input: Partial<PartnerInput>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (input.kind !== undefined) row.kind = input.kind;
  if (input.name !== undefined) row.name = input.name;
  if (input.cnpj !== undefined) row.cnpj = input.cnpj || null;
  if (input.address !== undefined) row.address = input.address || null;
  if (input.contactName !== undefined) row.contact_name = input.contactName || null;
  if (input.phone !== undefined) row.phone = input.phone || null;
  if (input.whatsapp !== undefined) row.whatsapp = input.whatsapp || null;
  if (input.email !== undefined) row.email = input.email || null;
  if (input.website !== undefined) row.website = input.website || null;
  if (input.partnershipTerms !== undefined)
    row.partnership_terms = input.partnershipTerms || null;
  if (input.commissionPercent !== undefined)
    row.commission_percent = input.commissionPercent;
  if (input.isActive !== undefined) row.is_active = input.isActive;
  return row;
}

function toPartner(row: Record<string, unknown>): PartnerCompany {
  return {
    ...(row as unknown as PartnerCompany),
    commission_percent: num(row.commission_percent),
    documents: Array.isArray(row.documents) ? row.documents : [],
  };
}

export async function listPartners(companyId: string): Promise<PartnerCompany[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('partner_companies')
    .select('*')
    .eq('company_id', companyId)
    .order('name');
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map(toPartner);
}

export async function createPartner(
  companyId: string,
  input: PartnerInput,
): Promise<PartnerCompany> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('partner_companies')
    .insert({ company_id: companyId, ...partnerToRow(input) })
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPartner(data as Record<string, unknown>);
}

export async function updatePartner(
  companyId: string,
  partnerId: string,
  input: Partial<PartnerInput>,
): Promise<PartnerCompany> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('partner_companies')
    .update(partnerToRow(input))
    .eq('company_id', companyId)
    .eq('id', partnerId)
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toPartner(data as Record<string, unknown>);
}

export async function deletePartner(companyId: string, partnerId: string): Promise<void> {
  const supabase = requireSupabase();
  // Desvincula os imóveis antes de excluir para não quebrar a FK.
  const { error: unlinkError } = await supabase
    .from('properties')
    .update({ partner_company_id: null })
    .eq('company_id', companyId)
    .eq('partner_company_id', partnerId);
  if (unlinkError) throw new Error(errorMessage(unlinkError));
  const { error } = await supabase
    .from('partner_companies')
    .delete()
    .eq('company_id', companyId)
    .eq('id', partnerId);
  if (error) throw new Error(errorMessage(error));
}

/** Vincula (ou desvincula, com null) um imóvel do catálogo de uma associada. */
export async function setPropertyPartner(
  companyId: string,
  propertyId: string,
  partnerCompanyId: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('properties')
    .update({ partner_company_id: partnerCompanyId })
    .eq('company_id', companyId)
    .eq('id', propertyId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Operações e comissões
// ---------------------------------------------------------------------------

export interface OperationInput {
  operationType: OperationType;
  propertyId?: string | null;
  buyerId?: string | null;
  sellerId?: string | null;
  brokerId?: string | null;
  partnerCompanyId?: string | null;
  propertyValue?: number | null;
  commissionPercent?: number | null;
  commissionStatus?: CommissionStatus;
  participants?: ParticipantInput[];
  expenses?: number;
  amountReceived?: number;
  monthlyRent?: number | null;
  adminPercent?: number | null;
  closedAt?: string | null;
  expectedPaymentAt?: string | null;
  notes?: string;
}

/**
 * Monta a linha do banco recalculando comissão total/líquida e os
 * valores das participações a partir dos percentuais informados.
 */
function operationToRow(input: OperationInput): Record<string, unknown> {
  const commission = computeCommission({
    operationType: input.operationType,
    propertyValue: input.propertyValue ?? null,
    commissionPercent: input.commissionPercent ?? null,
    monthlyRent: input.monthlyRent ?? null,
    adminPercent: input.adminPercent ?? null,
    expenses: input.expenses ?? 0,
    amountReceived: input.amountReceived ?? 0,
  });
  const participants: CommissionParticipant[] = computeParticipants(
    input.participants ?? [],
    commission.commissionNet,
  ).participants;

  return {
    operation_type: input.operationType,
    property_id: input.propertyId || null,
    buyer_id: input.buyerId || null,
    seller_id: input.sellerId || null,
    broker_id: input.brokerId || null,
    partner_company_id: input.partnerCompanyId || null,
    property_value: input.propertyValue ?? null,
    commission_percent: input.commissionPercent ?? null,
    commission_total: commission.commissionTotal,
    commission_net: commission.commissionNet,
    commission_status: input.commissionStatus ?? 'estimada',
    participants,
    expenses: input.expenses ?? 0,
    amount_received: input.amountReceived ?? 0,
    monthly_rent: input.monthlyRent ?? null,
    admin_percent: input.adminPercent ?? null,
    closed_at: input.closedAt || null,
    expected_payment_at: input.expectedPaymentAt || null,
    notes: input.notes || null,
  };
}

function toOperation(row: Record<string, unknown>): SalesOperation {
  return {
    ...(row as unknown as SalesOperation),
    property_value: num(row.property_value),
    commission_percent: num(row.commission_percent),
    commission_total: num(row.commission_total),
    commission_net: num(row.commission_net),
    expenses: num(row.expenses) ?? 0,
    amount_received: num(row.amount_received) ?? 0,
    monthly_rent: num(row.monthly_rent),
    admin_percent: num(row.admin_percent),
    participants: Array.isArray(row.participants)
      ? (row.participants as CommissionParticipant[])
      : [],
  };
}

export async function listOperations(companyId: string): Promise<SalesOperation[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('sales_operations')
    .select('*')
    .eq('company_id', companyId)
    .order('closed_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map(toOperation);
}

export async function createOperation(
  companyId: string,
  input: OperationInput,
): Promise<SalesOperation> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('sales_operations')
    .insert({ company_id: companyId, ...operationToRow(input) })
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toOperation(data as Record<string, unknown>);
}

export async function updateOperation(
  companyId: string,
  operationId: string,
  input: OperationInput,
): Promise<SalesOperation> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('sales_operations')
    .update(operationToRow(input))
    .eq('company_id', companyId)
    .eq('id', operationId)
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toOperation(data as Record<string, unknown>);
}

export async function setOperationStatus(
  companyId: string,
  operationId: string,
  status: CommissionStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('sales_operations')
    .update({ commission_status: status })
    .eq('company_id', companyId)
    .eq('id', operationId);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteOperation(companyId: string, operationId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('sales_operations')
    .delete()
    .eq('company_id', companyId)
    .eq('id', operationId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Regularização
// ---------------------------------------------------------------------------

export interface RegularizationInput {
  contactId?: string | null;
  propertyId?: string | null;
  procedureType: string;
  matricula?: string;
  registryOffice?: string;
  escritura?: string;
  iptu?: string;
  documentsAvailable?: string[];
  pendencies?: string[];
  agencies?: string;
  professionals?: string;
  costs?: number | null;
  fees?: number | null;
  amountPaid?: number;
  deadline?: string | null;
  stage?: RegularizationStage;
  nextActions?: string;
}

function regularizationToRow(input: RegularizationInput): Record<string, unknown> {
  return {
    contact_id: input.contactId || null,
    property_id: input.propertyId || null,
    procedure_type: input.procedureType || 'geral',
    matricula: input.matricula || null,
    registry_office: input.registryOffice || null,
    escritura: input.escritura || null,
    iptu: input.iptu || null,
    documents_available: input.documentsAvailable ?? [],
    pendencies: input.pendencies ?? [],
    agencies: input.agencies || null,
    professionals: input.professionals || null,
    costs: input.costs ?? null,
    fees: input.fees ?? null,
    amount_paid: input.amountPaid ?? 0,
    deadline: input.deadline || null,
    stage: input.stage ?? 'recepcao',
    next_actions: input.nextActions || null,
  };
}

function toRegularizationCase(row: Record<string, unknown>): RegularizationCase {
  return {
    ...(row as unknown as RegularizationCase),
    costs: num(row.costs),
    fees: num(row.fees),
    amount_paid: num(row.amount_paid) ?? 0,
    documents_available: Array.isArray(row.documents_available)
      ? (row.documents_available as string[])
      : [],
    pendencies: Array.isArray(row.pendencies) ? (row.pendencies as string[]) : [],
    history: Array.isArray(row.history)
      ? (row.history as RegularizationHistoryEntry[])
      : [],
  };
}

export async function listRegularizationCases(
  companyId: string,
): Promise<RegularizationCase[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('regularization_cases')
    .select('*')
    .eq('company_id', companyId)
    .order('deadline', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map(toRegularizationCase);
}

export async function createRegularizationCase(
  companyId: string,
  input: RegularizationInput,
  userId: string | null,
): Promise<RegularizationCase> {
  const supabase = requireSupabase();
  const stage = input.stage ?? 'recepcao';
  const history: RegularizationHistoryEntry[] = [
    { at: new Date().toISOString(), from_stage: null, to_stage: stage, by: userId },
  ];
  const { data, error } = await supabase
    .from('regularization_cases')
    .insert({ company_id: companyId, ...regularizationToRow(input), history })
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toRegularizationCase(data as Record<string, unknown>);
}

export async function updateRegularizationCase(
  companyId: string,
  caseId: string,
  input: RegularizationInput,
  previous: RegularizationCase,
  userId: string | null,
): Promise<RegularizationCase> {
  const supabase = requireSupabase();
  const row = regularizationToRow(input);
  const newStage = (row.stage as RegularizationStage) ?? previous.stage;
  if (newStage !== previous.stage) {
    row.history = [
      ...previous.history,
      {
        at: new Date().toISOString(),
        from_stage: previous.stage,
        to_stage: newStage,
        by: userId,
      } satisfies RegularizationHistoryEntry,
    ];
  }
  const { data, error } = await supabase
    .from('regularization_cases')
    .update(row)
    .eq('company_id', companyId)
    .eq('id', caseId)
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return toRegularizationCase(data as Record<string, unknown>);
}

/** Muda só a etapa, registrando no histórico do expediente. */
export async function setRegularizationStage(
  companyId: string,
  current: RegularizationCase,
  stage: RegularizationStage,
  userId: string | null,
  note?: string,
): Promise<void> {
  const supabase = requireSupabase();
  const history: RegularizationHistoryEntry[] = [
    ...current.history,
    {
      at: new Date().toISOString(),
      from_stage: current.stage,
      to_stage: stage,
      note: note || undefined,
      by: userId,
    },
  ];
  const { error } = await supabase
    .from('regularization_cases')
    .update({ stage, history })
    .eq('company_id', companyId)
    .eq('id', current.id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteRegularizationCase(
  companyId: string,
  caseId: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('regularization_cases')
    .delete()
    .eq('company_id', companyId)
    .eq('id', caseId);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// DIMOB
// ---------------------------------------------------------------------------

export async function listRentalContractsForDimob(
  companyId: string,
): Promise<DimobRentalContract[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rental_contracts')
    .select(
      'id, owner_id, tenant_id, property_id, start_date, end_date, monthly_value, admin_commission_percent, status',
    )
    .eq('company_id', companyId)
    .limit(1000);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: row.id as string,
    owner_id: row.owner_id as string,
    tenant_id: row.tenant_id as string,
    property_id: row.property_id as string,
    start_date: row.start_date as string,
    end_date: row.end_date as string,
    monthly_value: num(row.monthly_value) ?? 0,
    admin_commission_percent: num(row.admin_commission_percent),
    status: row.status as string,
  }));
}

function toDimobRecord(row: Record<string, unknown>): DimobRecord {
  return {
    ...(row as unknown as DimobRecord),
    rent_value: num(row.rent_value),
    commission_value: num(row.commission_value),
  };
}

export async function listDimobRecords(
  companyId: string,
  year: number,
): Promise<DimobRecord[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('dimob_records')
    .select('*')
    .eq('company_id', companyId)
    .eq('year', year)
    .order('month')
    .order('record_type');
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as Array<Record<string, unknown>>).map(toDimobRecord);
}

/**
 * Salva a consolidação do ano substituindo os registros ainda NÃO
 * transmitidos. Registros já marcados como transmitidos (manual) são
 * preservados e não são duplicados nem apagados.
 */
export async function saveDimobDrafts(
  companyId: string,
  year: number,
  drafts: DimobDraft[],
  validationNotesByIndex: Map<number, string>,
): Promise<number> {
  const supabase = requireSupabase();
  const { error: deleteError } = await supabase
    .from('dimob_records')
    .delete()
    .eq('company_id', companyId)
    .eq('year', year)
    .is('transmitted_at', null);
  if (deleteError) throw new Error(errorMessage(deleteError));

  if (drafts.length === 0) return 0;
  const rows = drafts.map((draft, index) => ({
    company_id: companyId,
    year: draft.year,
    month: draft.month,
    record_type: draft.record_type,
    owner_id: draft.owner_id,
    tenant_id: draft.tenant_id,
    property_id: draft.property_id,
    rental_contract_id: draft.rental_contract_id,
    rent_value: draft.rent_value,
    commission_value: draft.commission_value,
    validation_notes: validationNotesByIndex.get(index) ?? null,
  }));
  const { error } = await supabase.from('dimob_records').insert(rows);
  if (error) throw new Error(errorMessage(error));
  return rows.length;
}

/**
 * Registra MANUALMENTE que a declaração do ano foi transmitida no
 * programa oficial da Receita, com a nota do recibo informada pelo
 * usuário. Este sistema não transmite nada.
 */
export async function markDimobTransmitted(
  companyId: string,
  year: number,
  receiptNote: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('dimob_records')
    .update({ transmitted_at: new Date().toISOString(), receipt_note: receiptNote || null })
    .eq('company_id', companyId)
    .eq('year', year)
    .is('transmitted_at', null);
  if (error) throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// Funil
// ---------------------------------------------------------------------------

const FUNNEL_CONTACT_SELECT =
  'id, full_name, cpf, cnpj, phone, whatsapp, email, funnel_operation, funnel_stage, responsible_broker_id, created_at';

export async function listFunnelContacts(
  companyId: string,
  operation: FunnelOperation,
): Promise<FunnelContact[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(FUNNEL_CONTACT_SELECT)
    .eq('company_id', companyId)
    .eq('funnel_operation', operation)
    .order('created_at');
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as FunnelContact[];
}

/** Contatos ainda sem responsável (fila do rodízio), mais antigos primeiro. */
export async function listUnassignedContacts(companyId: string): Promise<FunnelContact[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contacts')
    .select(FUNNEL_CONTACT_SELECT)
    .eq('company_id', companyId)
    .is('responsible_broker_id', null)
    .order('created_at')
    .limit(200);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as FunnelContact[];
}

/** Coloca um contato no funil (etapa inicial) e registra no histórico. */
export async function addContactToFunnel(
  companyId: string,
  contactId: string,
  operation: FunnelOperation,
  stage: string,
  userId: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contacts')
    .update({ funnel_operation: operation, funnel_stage: stage })
    .eq('company_id', companyId)
    .eq('id', contactId);
  if (error) throw new Error(errorMessage(error));
  const { error: historyError } = await supabase.from('funnel_history').insert({
    company_id: companyId,
    contact_id: contactId,
    operation_type: operation,
    from_stage: null,
    to_stage: stage,
    reason: 'Contato incluído no funil',
    created_by: userId,
  });
  if (historyError) throw new Error(errorMessage(historyError));
}

/** Move um contato de etapa, com motivo, registrando em funnel_history. */
export async function moveFunnelContact(
  companyId: string,
  contact: FunnelContact,
  operation: FunnelOperation,
  toStage: string,
  reason: string,
  userId: string | null,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('contacts')
    .update({ funnel_operation: operation, funnel_stage: toStage })
    .eq('company_id', companyId)
    .eq('id', contact.id);
  if (error) throw new Error(errorMessage(error));
  const { error: historyError } = await supabase.from('funnel_history').insert({
    company_id: companyId,
    contact_id: contact.id,
    operation_type: operation,
    from_stage: contact.funnel_stage,
    to_stage: toStage,
    reason: reason || null,
    created_by: userId,
  });
  if (historyError) throw new Error(errorMessage(historyError));
}

// ---------------------------------------------------------------------------
// Rodízio
// ---------------------------------------------------------------------------

export async function getRodizioConfig(companyId: string): Promise<RodizioConfig | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rodizio_config')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data as RodizioConfig | null) ?? null;
}

export async function saveRodizioConfig(
  companyId: string,
  input: { brokerIds: string[]; isActive: boolean; alertHours: number | null },
): Promise<RodizioConfig> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rodizio_config')
    .upsert(
      {
        company_id: companyId,
        broker_ids: input.brokerIds,
        is_active: input.isActive,
        alert_hours: input.alertHours,
      },
      { onConflict: 'company_id' },
    )
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as RodizioConfig;
}

export async function listRodizioAssignments(
  companyId: string,
): Promise<RodizioAssignment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rodizio_assignments')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RodizioAssignment[];
}

export interface DistributeResult {
  contact: FunnelContact;
  brokerId: string;
}

/**
 * Distribui o próximo contato sem responsável ao próximo corretor do
 * rodízio: grava responsible_broker_id no contato, registra em
 * rodizio_assignments e avança o índice. Se o contato ainda não está
 * em nenhum funil, entra no funil da operação informada como
 * "novo_contato". Devolve null se não há contato aguardando.
 */
export async function distributeNextContact(
  companyId: string,
  operation: FunnelOperation,
  userId: string | null,
): Promise<DistributeResult | null> {
  const supabase = requireSupabase();
  const config = await getRodizioConfig(companyId);
  if (!config || !config.is_active) {
    throw new Error('O rodízio não está ativo. Configure os corretores e ative o rodízio.');
  }
  const pick = pickNextBroker(config.broker_ids, config.next_index);
  if (!pick) {
    throw new Error('Nenhum corretor selecionado na configuração do rodízio.');
  }

  const waiting = await listUnassignedContacts(companyId);
  const contact = waiting[0];
  if (!contact) return null;

  const update: Record<string, unknown> = { responsible_broker_id: pick.brokerId };
  if (!contact.funnel_operation) {
    update.funnel_operation = operation;
    update.funnel_stage = contact.funnel_stage ?? 'novo_contato';
  }
  const { error } = await supabase
    .from('contacts')
    .update(update)
    .eq('company_id', companyId)
    .eq('id', contact.id)
    .is('responsible_broker_id', null);
  if (error) throw new Error(errorMessage(error));

  const { error: assignmentError } = await supabase.from('rodizio_assignments').insert({
    company_id: companyId,
    contact_id: contact.id,
    broker_id: pick.brokerId,
    assigned_by: userId,
    reason: 'Distribuição automática pelo rodízio',
  });
  if (assignmentError) throw new Error(errorMessage(assignmentError));

  const { error: configError } = await supabase
    .from('rodizio_config')
    .update({ next_index: pick.nextIndex })
    .eq('company_id', companyId)
    .eq('id', config.id);
  if (configError) throw new Error(errorMessage(configError));

  return { contact, brokerId: pick.brokerId };
}
