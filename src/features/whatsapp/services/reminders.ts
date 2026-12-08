/**
 * Motor de recordatorios (Etapa 14).
 *
 * TIPOS (arquitectura §10.2 y plan de ejecución, Etapa 14):
 *  - confirmación de visita (24 h antes),
 *  - recordatorio de vencimiento de alquiler (próximo o vencido),
 *  - contrato de alquiler por vencer (30 días).
 *
 * `generateDueReminders` construye los candidatos desde los datos
 * reales (cargos, visitas, contratos), crea UN recordatorio por
 * candidato y SOLO para contactos con consentimiento de WhatsApp
 * registrado (los demás se cuentan como omitidos, no se encolan).
 * El recordatorio en sí es interno (tabla `reminders`); el mensaje
 * de WhatsApp correspondiente se encola aparte con
 * `queueOutboundMessage` (services/messages.ts), que vuelve a
 * verificar el consentimiento. Nada se envía sin consentimiento.
 *
 * Los recordatorios ya creados para la misma entidad no se duplican:
 * si existe uno pendiente para esa entidad y ese tipo, se omite.
 */
import { requireSupabase } from '@/lib/supabase';
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import type { Reminder, ReminderStatus } from '../types';
import { hasWhatsAppConsent } from './consent';

type SupabaseClient = ReturnType<typeof requireSupabase>;

export const VISIT_REMINDER_LEAD_HOURS = 24;
export const RENT_REMINDER_LEAD_DAYS = 3;
export const CONTRACT_REMINDER_LEAD_DAYS = 30;

export type ReminderKind = 'rent_due' | 'visit' | 'contract_expiring';

export interface ReminderCandidate {
  kind: ReminderKind;
  relatedEntityType: string;
  relatedEntityId: string;
  contactId: string;
  title: string;
  message: string;
  remindAt: string;
}

interface ChargeRow {
  id: string;
  rental_contract_id: string;
  reference_month: string;
  due_date: string;
  expected_value: number;
  paid_value: number;
  status: string;
}

interface ContractRow {
  id: string;
  property_id: string;
  tenant_id: string;
  end_date: string;
  monthly_value: number;
  status: string;
}

interface VisitRow {
  id: string;
  property_id: string;
  client_id: string;
  scheduled_at: string;
  status: string;
}

interface ContactRow {
  id: string;
  full_name: string;
  whatsapp: string | null;
  consent_lgpd_at: string | null;
  consent_lgpd_source: string | null;
}

interface PropertyRow {
  id: string;
  code: string;
  title: string;
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

/**
 * Construye candidatos a recordatorio desde datos ya cargados.
 * Función pura (sin Supabase): se prueba con datos de prueba.
 * `now` es inyectable para pruebas.
 */
export function buildReminderCandidates(
  input: {
    charges: ChargeRow[];
    contracts: ContractRow[];
    visits: VisitRow[];
    contacts: ContactRow[];
    properties: PropertyRow[];
  },
  now: Date = new Date(),
): ReminderCandidate[] {
  const today = dateOnly(now.toISOString());
  const candidates: ReminderCandidate[] = [];
  const contactById = new Map(input.contacts.map((c) => [c.id, c]));
  const propertyById = new Map(input.properties.map((p) => [p.id, p]));
  const contractById = new Map(input.contracts.map((c) => [c.id, c]));
  const propertyLabel = (id: string): string => {
    const property = propertyById.get(id);
    return property ? `${property.code} — ${property.title}` : 'Inmueble no identificado';
  };

  for (const charge of input.charges) {
    const pending = charge.expected_value - charge.paid_value;
    const isOverdue =
      charge.status === 'overdue' ||
      (pending > 0 &&
        (charge.status === 'pending' || charge.status === 'partially_paid') &&
        dateOnly(charge.due_date) < today);
    const dueSoon =
      !isOverdue &&
      dateOnly(charge.due_date) >= today &&
      dateOnly(charge.due_date) <= dateOnly(addDays(now, RENT_REMINDER_LEAD_DAYS).toISOString());
    if (!isOverdue && !dueSoon) continue;
    const contract = contractById.get(charge.rental_contract_id);
    if (!contract) continue;
    const tenant = contactById.get(contract.tenant_id);
    if (!tenant) continue;
    candidates.push({
      kind: 'rent_due',
      relatedEntityType: 'rent_charge',
      relatedEntityId: charge.id,
      contactId: tenant.id,
      title: isOverdue
        ? `Alquiler vencido ${charge.reference_month} — ${tenant.full_name}`
        : `Vencimiento de alquiler ${charge.reference_month} — ${tenant.full_name}`,
      message: isOverdue
        ? `El alquiler de ${charge.reference_month} (${formatBRL(charge.expected_value)}) venció el ${formatDate(charge.due_date)}. Pendiente: ${formatBRL(pending)}.`
        : `El alquiler de ${charge.reference_month} (${formatBRL(charge.expected_value)}) vence el ${formatDate(charge.due_date)}.`,
      remindAt: now.toISOString(),
    });
  }

  for (const visit of input.visits) {
    const scheduled = new Date(visit.scheduled_at);
    const remindAt = new Date(scheduled.getTime() - VISIT_REMINDER_LEAD_HOURS * 60 * 60 * 1000);
    if (remindAt.getTime() < now.getTime()) continue;
    const client = contactById.get(visit.client_id);
    if (!client) continue;
    candidates.push({
      kind: 'visit',
      relatedEntityType: 'visit',
      relatedEntityId: visit.id,
      contactId: client.id,
      title: `Confirmar visita — ${client.full_name}`,
      message: `Visita a ${propertyLabel(visit.property_id)} el ${formatDateTime(visit.scheduled_at)}. Confirmar por WhatsApp 24 h antes.`,
      remindAt: remindAt.toISOString(),
    });
  }

  for (const contract of input.contracts) {
    const endDate = dateOnly(contract.end_date);
    if (endDate < today) continue;
    if (endDate > dateOnly(addDays(now, CONTRACT_REMINDER_LEAD_DAYS).toISOString())) continue;
    const tenant = contactById.get(contract.tenant_id);
    if (!tenant) continue;
    candidates.push({
      kind: 'contract_expiring',
      relatedEntityType: 'rental_contract',
      relatedEntityId: contract.id,
      contactId: tenant.id,
      title: `Contrato por vencer — ${tenant.full_name}`,
      message: `El contrato de alquiler de ${propertyLabel(contract.property_id)} vence el ${formatDate(contract.end_date)} (${formatBRL(contract.monthly_value)}/mes). Acordar la renovación con propietario e inquilino.`,
      remindAt: now.toISOString(),
    });
  }

  return candidates;
}

export interface GenerateResult {
  created: number;
  skippedNoConsent: number;
  skippedDuplicate: number;
}

/**
 * Genera los recordatorios pendientes desde los datos reales de la
 * empresa. Solo crea recordatorios para contactos con consentimiento
 * de WhatsApp; los demás se cuentan como omitidos.
 */
export async function generateDueReminders(
  companyId: string,
  now: Date = new Date(),
): Promise<GenerateResult> {
  const supabase: SupabaseClient = requireSupabase();
  const [chargesRes, contractsRes, visitsRes, contactsRes, propertiesRes, existingRes] =
    await Promise.all([
      supabase
        .from('rent_charges')
        .select('id, rental_contract_id, reference_month, due_date, expected_value, paid_value, status')
        .eq('company_id', companyId)
        .in('status', ['pending', 'partially_paid', 'overdue']),
      supabase
        .from('rental_contracts')
        .select('id, property_id, tenant_id, end_date, monthly_value, status')
        .eq('company_id', companyId)
        .eq('status', 'active'),
      supabase
        .from('visits')
        .select('id, property_id, client_id, scheduled_at, status')
        .eq('company_id', companyId)
        .in('status', ['scheduled', 'confirmed'])
        .gte('scheduled_at', now.toISOString()),
      supabase
        .from('contacts')
        .select('id, full_name, whatsapp, consent_lgpd_at, consent_lgpd_source')
        .eq('company_id', companyId),
      supabase.from('properties').select('id, code, title').eq('company_id', companyId),
      supabase
        .from('reminders')
        .select('related_entity_type, related_entity_id')
        .eq('company_id', companyId)
        .eq('status', 'pending'),
    ]);

  for (const [name, res] of [
    ['rent_charges', chargesRes],
    ['rental_contracts', contractsRes],
    ['visits', visitsRes],
    ['contacts', contactsRes],
    ['properties', propertiesRes],
    ['reminders', existingRes],
  ] as const) {
    if (res.error) throw new Error(`No se pudieron cargar los datos (${name}): ${errorMessage(res.error)}`);
  }

  const contacts = (contactsRes.data ?? []) as ContactRow[];
  const candidates = buildReminderCandidates(
    {
      charges: (chargesRes.data ?? []) as ChargeRow[],
      contracts: (contractsRes.data ?? []) as ContractRow[],
      visits: (visitsRes.data ?? []) as VisitRow[],
      contacts,
      properties: (propertiesRes.data ?? []) as PropertyRow[],
    },
    now,
  );

  const contactById = new Map(contacts.map((c) => [c.id, c]));
  const existingKeys = new Set(
    ((existingRes.data ?? []) as Array<{ related_entity_type: string | null; related_entity_id: string | null }>).map(
      (row) => `${row.related_entity_type}:${row.related_entity_id}`,
    ),
  );

  const result: GenerateResult = { created: 0, skippedNoConsent: 0, skippedDuplicate: 0 };
  for (const candidate of candidates) {
    const contact = contactById.get(candidate.contactId);
    if (!hasWhatsAppConsent(contact)) {
      result.skippedNoConsent += 1;
      continue;
    }
    if (existingKeys.has(`${candidate.relatedEntityType}:${candidate.relatedEntityId}`)) {
      result.skippedDuplicate += 1;
      continue;
    }
    const { error } = await supabase.from('reminders').insert({
      company_id: companyId,
      user_id: null,
      related_entity_type: candidate.relatedEntityType,
      related_entity_id: candidate.relatedEntityId,
      title: candidate.title,
      message: candidate.message,
      remind_at: candidate.remindAt,
      status: 'pending',
    });
    if (error) throw new Error(`No se pudo crear el recordatorio: ${errorMessage(error)}`);
    result.created += 1;
  }
  return result;
}

export async function listReminders(companyId: string): Promise<Reminder[]> {
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('reminders')
    .select('*')
    .eq('company_id', companyId)
    .order('remind_at', { ascending: true });
  if (error) throw new Error(`No se pudieron cargar los recordatorios: ${errorMessage(error)}`);
  return (data ?? []) as Reminder[];
}

export async function createReminder(
  companyId: string,
  input: { title: string; message?: string; remindAt: string; relatedEntityType?: string; relatedEntityId?: string },
): Promise<Reminder> {
  const title = input.title.trim();
  if (!title) throw new Error('El título del recordatorio es obligatorio.');
  if (!input.remindAt) throw new Error('La fecha y hora del recordatorio son obligatorias.');
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('reminders')
    .insert({
      company_id: companyId,
      user_id: null,
      related_entity_type: input.relatedEntityType || null,
      related_entity_id: input.relatedEntityId || null,
      title,
      message: input.message?.trim() || null,
      remind_at: input.remindAt,
      status: 'pending',
    })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo crear el recordatorio: ${errorMessage(error)}`);
  return data as Reminder;
}

export async function setReminderStatus(
  companyId: string,
  reminderId: string,
  status: ReminderStatus,
  snoozeUntil?: string,
): Promise<void> {
  const supabase: SupabaseClient = requireSupabase();
  const patch: Record<string, unknown> = { status };
  if (status === 'snoozed' && snoozeUntil) patch.remind_at = snoozeUntil;
  const { error } = await supabase
    .from('reminders')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', reminderId);
  if (error) throw new Error(`No se pudo actualizar el recordatorio: ${errorMessage(error)}`);
}
