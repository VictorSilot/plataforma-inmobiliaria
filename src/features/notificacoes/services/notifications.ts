import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type {
  AppNotification,
  NotificationChannel,
  NotificationPreference,
} from '../types';

/**
 * Serviço do centro de notificações (seção 18).
 *
 * - `notifications` (migração 015): leitura e UPDATE das próprias
 *   notificações. Não há INSERT/DELETE para `authenticated`: quem cria
 *   notificações é a plataforma (service_role / Edge Functions), então
 *   este serviço nunca tenta criar nem apagar.
 * - `notification_preferences` (migração 018): preferências do usuário
 *   por canal × categoria, gravadas com upsert sobre a UNIQUE
 *   (company_id, user_id, channel, category). A migração 018 não criou
 *   trigger de updated_at para esta tabela, por isso o upsert informa
 *   `updated_at` explicitamente.
 *
 * Guardar preferência de e-mail/WhatsApp NÃO ativa envio algum: esses
 * canais requerem integração e credenciais ainda não configuradas.
 * Só o canal interno (esta lista) está ativo.
 */

/** Notificações do usuário na empresa, mais recentes primeiro. */
export async function listarNotificacoes(
  companyId: string,
  userId: string,
): Promise<AppNotification[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as AppNotification[];
}

/** Marca uma notificação própria como lida (status + read_at). */
export async function marcarComoLida(
  companyId: string,
  userId: string,
  notificationId: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('notifications')
    .update({ status: 'read', read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .eq('status', 'unread');
  if (error) throw new Error(errorMessage(error));
}

/** Marca todas as não lidas do usuário como lidas. */
export async function marcarTodasComoLidas(companyId: string, userId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('notifications')
    .update({ status: 'read', read_at: new Date().toISOString() })
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .eq('status', 'unread');
  if (error) throw new Error(errorMessage(error));
}

/** Preferências gravadas do usuário (ausência de linha = ativado). */
export async function listarPreferencias(
  companyId: string,
  userId: string,
): Promise<NotificationPreference[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('notification_preferences')
    .select('*')
    .eq('company_id', companyId)
    .eq('user_id', userId);
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as NotificationPreference[];
}

export interface SalvarPreferenciaInput {
  companyId: string;
  userId: string;
  channel: NotificationChannel;
  category: string;
  isEnabled: boolean;
}

/** Cria ou atualiza a preferência de um canal × categoria. */
export async function salvarPreferencia(input: SalvarPreferenciaInput): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('notification_preferences').upsert(
    {
      company_id: input.companyId,
      user_id: input.userId,
      channel: input.channel,
      category: input.category,
      is_enabled: input.isEnabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'company_id,user_id,channel,category' },
  );
  if (error) throw new Error(errorMessage(error));
}
