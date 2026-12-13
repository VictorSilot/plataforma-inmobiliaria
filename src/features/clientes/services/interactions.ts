import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  ContactInteraction,
  InteractionChannel,
  InteractionType,
} from '../types';

/**
 * Serviço de histórico de interações (Etapa 3).
 *
 * O acompanhamento em 30/60/90 dias vive em `next_contact_at`: a data é
 * calculada aqui, na aplicação, ao registrar a interação (ver
 * modelo-de-datos.md §4.4). `nextContactDate()` é pura e está coberta
 * por testes.
 */

/** Dias de acompanhamento permitidos ao registrar uma interação. */
export type FollowUpDays = 30 | 60 | 90;

/** Data do próximo contato: `days` dias depois de `from` (hoje por padrão). */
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
  /** Próximo contato em 30, 60 ou 90 dias (null = sem acompanhamento). */
  nextContactInDays?: FollowUpDays | null;
  nextContactReason?: string;
}

/** Histórico de um contato, em ordem cronológica inversa (mais recente primeiro). */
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

/** Registra uma interação; calcula next_contact_at se for pedido acompanhamento. */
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

/** Interações com próximo contato pendente (para acompanhamento). */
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
