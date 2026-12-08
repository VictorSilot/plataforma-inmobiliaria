import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ContactInteraction,
  InteractionChannel,
  InteractionType,
} from '../types';

/**
 * Servicio de historial de interacciones (Etapa 3).
 *
 * El seguimiento a 30/60/90 días vive en `next_contact_at`: la fecha se
 * calcula aquí, en la aplicación, al registrar la interacción (ver
 * modelo-de-datos.md §4.4). `nextContactDate()` es pura y está cubierta
 * por pruebas.
 */

/** Días de seguimiento permitidos al registrar una interacción. */
export type FollowUpDays = 30 | 60 | 90;

/** Fecha del próximo contacto: `days` días después de `from` (hoy por defecto). */
export function nextContactDate(days: FollowUpDays, from: Date = new Date()): Date {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return date;
}

export interface AddInteractionInput {
  type: InteractionType;
  channel?: InteractionChannel;
  subject?: string;
  notes: string;
  occurredAt?: string;
  /** Próximo contacto en 30, 60 o 90 días (null = sin seguimiento). */
  nextContactInDays?: FollowUpDays | null;
  nextContactReason?: string;
}

/** Historial de un contacto, en orden cronológico inverso (más reciente primero). */
export async function listInteractions(
  companyId: string,
  contactId: string,
): Promise<ContactInteraction[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contact_interactions')
    .select('*')
    .eq('company_id', companyId)
    .eq('contact_id', contactId)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactInteraction[];
}

/** Registra una interacción; calcula next_contact_at si se pide seguimiento. */
export async function addInteraction(
  companyId: string,
  contactId: string,
  userId: string | null,
  input: AddInteractionInput,
): Promise<ContactInteraction> {
  const supabase = requireSupabase();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const nextContactAt = input.nextContactInDays
    ? nextContactDate(input.nextContactInDays, new Date(occurredAt)).toISOString()
    : null;

  const { data, error } = await supabase
    .from('contact_interactions')
    .insert({
      company_id: companyId,
      contact_id: contactId,
      user_id: userId,
      type: input.type,
      channel: input.channel || null,
      subject: input.subject || null,
      notes: input.notes,
      occurred_at: occurredAt,
      next_contact_at: nextContactAt,
      next_contact_reason: input.nextContactReason || null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ContactInteraction;
}

/** Interacciones con próximo contacto pendiente (para seguimiento). */
export async function listPendingFollowUps(companyId: string): Promise<ContactInteraction[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('contact_interactions')
    .select('*')
    .eq('company_id', companyId)
    .not('next_contact_at', 'is', null)
    .order('next_contact_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ContactInteraction[];
}
