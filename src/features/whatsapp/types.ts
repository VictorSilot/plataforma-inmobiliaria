/**
 * Tipos del módulo de WhatsApp (Etapa 14).
 *
 * Espejan las columnas de `messages`, `message_templates` y `reminders`
 * (migración 014, según docs/modelo-de-datos.md §17).
 *
 * MODO SIMULACIÓN: mientras no haya cuenta de WhatsApp Business ni
 * credenciales de Meta, ningún mensaje sale de la plataforma. Los
 * mensajes salientes se guardan con status = 'simulated' y la interfaz
 * los muestra siempre con la etiqueta SIMULADO. Nunca se presentan
 * como enviados.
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
  queued: 'En cola',
  sent: 'Enviado',
  delivered: 'Entregado',
  read: 'Leído',
  failed: 'Fallido',
  received: 'Recibido',
  simulated: 'SIMULADO',
};

export const MESSAGE_DIRECTION_LABELS: Record<MessageDirection, string> = {
  inbound: 'Entrante',
  outbound: 'Saliente',
};

export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'Correo',
  sms: 'SMS',
};

export const REMINDER_STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Pendiente',
  sent: 'Enviado',
  done: 'Completado',
  cancelled: 'Cancelado',
  snoozed: 'Pospuesto',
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
