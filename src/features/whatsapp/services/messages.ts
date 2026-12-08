/**
 * Bandeja de mensajes de WhatsApp (Etapa 14).
 *
 * FLUJO:
 *  1. `queueOutboundMessage` verifica el consentimiento del contacto
 *     y guarda el mensaje en `messages`. Si WhatsApp está configurado,
 *     queda con status = 'queued' (pendiente de envío real); si no,
 *     queda con status = 'simulated' (modo simulación: NUNCA enviado).
 *  2. `dispatchQueuedMessage` intenta el envío real de un mensaje en
 *     cola. Sin configuración, lo marca como 'simulated' y no llama a
 *     ninguna API. Con configuración, llama a la Cloud API y actualiza
 *     el estado a 'sent' (con sent_at y el id de Meta) o 'failed'.
 *  3. `recordInboundMessage` registra un mensaje entrante con
 *     direction = 'inbound' y status = 'received'.
 *
 * LÍMITE POR CONTACTO Y DÍA (arquitectura §10.3): máximo 3 mensajes
 * iniciados por la empresa por contacto y por día. `queueOutboundMessage`
 * lo verifica contando los mensajes salientes de hoy antes de encolar.
 */
import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Message, MessageStatus } from '../types';
import { assertWhatsAppConsent, type ContactConsent } from './consent';
import {
  isWhatsAppConfigured,
  readWhatsAppConfig,
  sendWhatsAppTemplateMessage,
  type SendResult,
} from './whatsappApi';
import { renderTemplate } from './templates';

type SupabaseClient = ReturnType<typeof requireSupabase>;

export const MAX_COMPANY_INITIATED_PER_CONTACT_PER_DAY = 3;

export async function listMessages(companyId: string, limit = 100): Promise<Message[]> {
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`No se pudieron cargar los mensajes: ${errorMessage(error)}`);
  return (data ?? []) as Message[];
}

export interface QueueOutboundInput {
  contact: ContactConsent;
  channel?: 'whatsapp';
  templateId?: string | null;
  templateName?: string | null;
  templateBody?: string | null;
  /** Variables para sustituir en la plantilla (datos reales). */
  variables?: Record<string, string | number | null | undefined>;
  /** Texto ya compuesto (cuando no se usa plantilla). */
  body?: string;
}

/**
 * Encola un mensaje saliente para un contacto CON consentimiento.
 * Devuelve el mensaje guardado. Sin credenciales de WhatsApp el
 * estado es 'simulated' y el mensaje NUNCA se envía.
 */
export async function queueOutboundMessage(
  companyId: string,
  input: QueueOutboundInput,
): Promise<Message> {
  assertWhatsAppConsent(input.contact);

  const supabase: SupabaseClient = requireSupabase();

  // Límite por contacto y día (arquitectura §10.3).
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const { data: todayMessages, error: countError } = await supabase
    .from('messages')
    .select('id')
    .eq('company_id', companyId)
    .eq('contact_id', input.contact.id)
    .eq('direction', 'outbound')
    .gte('created_at', todayStart.toISOString());
  if (countError) throw new Error(`No se pudo verificar el límite diario: ${errorMessage(countError)}`);
  if ((todayMessages ?? []).length >= MAX_COMPANY_INITIATED_PER_CONTACT_PER_DAY) {
    throw new Error(
      `Límite alcanzado: ya se enviaron ${MAX_COMPANY_INITIATED_PER_CONTACT_PER_DAY} mensajes a ${input.contact.full_name} hoy.`,
    );
  }

  let body = input.body?.trim() ?? '';
  if (input.templateBody) {
    const rendered = renderTemplate(input.templateBody, input.variables ?? {});
    if (rendered.missing.length > 0) {
      throw new Error(
        `La plantilla tiene variables sin valor: ${rendered.missing.map((v) => `{{${v}}}`).join(', ')}. No se encoló el mensaje.`,
      );
    }
    body = rendered.text;
  }
  if (!body) throw new Error('El mensaje no tiene contenido.');

  const configured = isWhatsAppConfigured();
  const status: MessageStatus = configured ? 'queued' : 'simulated';
  const { data, error } = await supabase
    .from('messages')
    .insert({
      company_id: companyId,
      contact_id: input.contact.id,
      template_id: input.templateId ?? null,
      channel: input.channel ?? 'whatsapp',
      direction: 'outbound',
      status,
      subject: null,
      body,
      metadata: {
        mode: configured ? 'queued' : 'simulated',
        template_name: input.templateName ?? null,
        reason: configured
          ? null
          : 'WhatsApp no configurado: sin credenciales de Meta. Mensaje guardado en modo simulación, nunca enviado.',
      },
      created_by: null,
    })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo encolar el mensaje: ${errorMessage(error)}`);
  return data as Message;
}

/**
 * Intenta el envío real de un mensaje en cola. Sin configuración,
 * lo marca como 'simulated' SIN llamar a ninguna API.
 */
export async function dispatchQueuedMessage(
  companyId: string,
  message: Message,
  fetchImpl: typeof fetch = fetch,
): Promise<{ message: Message; result: SendResult }> {
  if (message.direction !== 'outbound') {
    throw new Error('Solo se pueden enviar mensajes salientes.');
  }
  if (message.status !== 'queued' && message.status !== 'simulated') {
    throw new Error(`El mensaje ya no está en cola (estado: ${message.status}).`);
  }
  const supabase: SupabaseClient = requireSupabase();
  const config = readWhatsAppConfig();

  if (!config) {
    const { data, error } = await supabase
      .from('messages')
      .update({
        status: 'simulated',
        metadata: {
          ...(message.metadata ?? {}),
          mode: 'simulated',
          reason: 'WhatsApp no configurado: sin credenciales de Meta. Mensaje guardado en modo simulación, nunca enviado.',
        },
      })
      .eq('company_id', companyId)
      .eq('id', message.id)
      .select('*')
      .single();
    if (error) throw new Error(`No se pudo actualizar el mensaje: ${errorMessage(error)}`);
    return { message: data as Message, result: { mode: 'simulated' } };
  }

  // Para enviar por la API hace falta el número del contacto y el
  // nombre de la plantilla; sin ellos el envío real no es posible.
  const templateName = (message.metadata?.template_name as string | undefined) ?? null;
  const contactPhone = (message.metadata?.to as string | undefined) ?? null;
  if (!templateName || !contactPhone) {
    throw new Error(
      'El mensaje no tiene plantilla ni número de destino registrados: no se puede enviar por la API. Complétalo en la bandeja.',
    );
  }
  const result = await sendWhatsAppTemplateMessage(
    { to: contactPhone, templateName },
    config,
    fetchImpl,
  );
  const patch =
    result.mode === 'sent'
      ? {
          status: 'sent' as MessageStatus,
          sent_at: new Date().toISOString(),
          metadata: {
            ...(message.metadata ?? {}),
            mode: 'sent',
            provider_message_id: result.providerMessageId,
          },
        }
      : {
          status: 'failed' as MessageStatus,
          metadata: { ...(message.metadata ?? {}), mode: 'failed', error: result.error },
        };
  const { data, error } = await supabase
    .from('messages')
    .update(patch)
    .eq('company_id', companyId)
    .eq('id', message.id)
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo actualizar el mensaje: ${errorMessage(error)}`);
  return { message: data as Message, result };
}

/** Registra un mensaje entrante (recibido por webhook o cargado a mano). */
export async function recordInboundMessage(
  companyId: string,
  input: {
    contactId: string | null;
    body: string;
    providerMessageId?: string | null;
  },
): Promise<Message> {
  const supabase: SupabaseClient = requireSupabase();
  const { data, error } = await supabase
    .from('messages')
    .insert({
      company_id: companyId,
      contact_id: input.contactId,
      template_id: null,
      channel: 'whatsapp',
      direction: 'inbound',
      status: 'received',
      subject: null,
      body: input.body,
      metadata: { provider_message_id: input.providerMessageId ?? null },
      created_by: null,
    })
    .select('*')
    .single();
  if (error) throw new Error(`No se pudo registrar el mensaje entrante: ${errorMessage(error)}`);
  return data as Message;
}
