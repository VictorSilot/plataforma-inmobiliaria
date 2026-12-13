/**
 * Tipos do módulo de WhatsApp (Etapa 14).
 *
 * Espelham as colunas de `messages`, `message_templates` e `reminders`
 * (migração 014, segundo docs/modelo-de-datos.md §17).
 *
 * MODO SIMULAÇÃO: enquanto não houver conta do WhatsApp Business nem
 * credenciais da Meta, nenhuma mensagem sai da plataforma. As
 * mensagens enviadas são salvas com status = 'simulated' e a interface
 * as mostra sempre com o rótulo SIMULADO. Nunca são apresentadas
 * como enviadas.
 */

export type MessageDirection = 'inbound' | 'outbound';
export type MessageChannel = 'whatsapp' | 'email' | 'sms';
export type MessageStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'received'
  | 'simulated';
export type ReminderStatus = 'pending' | 'sent' | 'done' | 'cancelled' | 'snoozed';

export interface Message {
  id: string;
  company_id: string;
  contact_id: string | null;
  template_id: string | null;
  channel: MessageChannel;
  direction: MessageDirection;
  status: MessageStatus;
  subject: string | null;
  body: string;
  metadata: Record<string, unknown>;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageTemplate {
  id: string;
  company_id: string;
  name: string;
  channel: MessageChannel;
  subject: string | null;
  body: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Reminder {
  id: string;
  company_id: string;
  user_id: string | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  title: string;
  message: string | null;
  remind_at: string;
  status: ReminderStatus;
  created_at: string;
  updated_at: string;
}

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  queued: 'Na fila',
  sent: 'Enviado',
  delivered: 'Entregue',
  read: 'Lido',
  failed: 'Falhou',
  received: 'Recibido',
  simulated: 'SIMULADO',
};

export const MESSAGE_DIRECTION_LABELS: Record<MessageDirection, string> = {
  inbound: 'Recebida',
  outbound: 'Enviada',
};

export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  sms: 'SMS',
};

export const REMINDER_STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Pendente',
  sent: 'Enviado',
  done: 'Concluído',
  cancelled: 'Cancelado',
  snoozed: 'Adiado',
};

export const MESSAGE_STATUS_BADGE_VARIANT: Record<
  MessageStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  queued: 'info',
  sent: 'success',
  delivered: 'success',
  read: 'success',
  failed: 'danger',
  received: 'default',
  simulated: 'warning',
};
