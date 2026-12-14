/**
 * Tipos do centro de notificações (seção 18).
 *
 * Espelham as tabelas existentes:
 * - `notifications` (migração 015_auditoria.sql): company_id, user_id,
 *   type (notification_type), title, message, payload,
 *   related_entity_type/id, status (notification_status), read_at.
 *   RLS: cada usuário só vê e atualiza as próprias; INSERT/DELETE não
 *   são concedidos a `authenticated` (quem cria é a plataforma).
 * - `notification_preferences` (migração 018_evolucao_mariel_lopez.sql):
 *   company_id, user_id, channel ('interno'|'email'|'whatsapp'),
 *   category (texto livre), is_enabled, com UNIQUE
 *   (company_id, user_id, channel, category). RLS por empresa.
 */

/** Valores do enum notification_type (migração 015). */
export type NotificationType =
  'task' | 'payment' | 'contract' | 'visit' | 'case' | 'system' | 'other';

/** Valores do enum notification_status (migração 015). */
export type NotificationStatus = 'unread' | 'read' | 'archived';

export interface AppNotification {
  id: string;
  company_id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string | null;
  payload: Record<string, unknown>;
  related_entity_type: string | null;
  related_entity_id: string | null;
  status: NotificationStatus;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Canais aceitos pelo CHECK de notification_preferences.channel. */
export type NotificationChannel = 'interno' | 'email' | 'whatsapp';

export interface NotificationPreference {
  id: string;
  company_id: string;
  user_id: string;
  channel: NotificationChannel;
  category: string;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}
