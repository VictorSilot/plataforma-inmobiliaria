/**
 * Caixa de entrada de mensagens do WhatsApp (Etapa 14).
 *
 * FLUXO:
 *  1. `queueOutboundMessage` verifica o consentimento do contato
 *     e salva a mensagem em `messages`. Se o WhatsApp estiver configurado,
 *     ela fica com status = 'queued' (pendente de envio real); se não,
 *     fica com status = 'simulated' (modo simulação: NUNCA enviada).
 *  2. `dispatchQueuedMessage` tenta o envio real de uma mensagem na
 *     fila. Sem configuração, marca-a como 'simulated' e não chama
 *     nenhuma API. Com configuração, chama a Cloud API e atualiza
 *     o estado para 'sent' (com sent_at e o id da Meta) ou 'failed'.
 *  3. `recordInboundMessage` registra uma mensagem de entrada com
 *     direction = 'inbound' e status = 'received'.
 *
 * LIMITE POR CONTATO E DIA (arquitetura §10.3): no máximo 3 mensagens
 * iniciadas pela empresa por contato e por dia. `queueOutboundMessage`
 * verifica isso contando as mensagens enviadas de hoje antes de enfileirar.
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
  if (error) throw new Error(`Não foi possível carregar as mensagens: ${errorMessage(error)}`);
  return (data ?? []) as Message[];
}

export interface QueueOutboundInput {
  contact: ContactConsent;
  channel?: 'whatsapp';
  templateId?: string | null;
  templateName?: string | null;
  templateBody?: string | null;
  /** Variáveis para substituir no modelo (dados reais). */
  variables?: Record<string, string | number | null | undefined>;
  /** Texto já composto (quando nenhum modelo é usado). */
  body?: string;
}

/**
 * Enfileira uma mensagem de saída para um contato COM consentimento.
 * Retorna a mensagem salva. Sem credenciais do WhatsApp o
 * estado é 'simulated' e a mensagem NUNCA é enviada.
 */
export async function queueOutboundMessage(
  companyId: string,
  input: QueueOutboundInput,
): Promise<Message> {
  assertWhatsAppConsent(input.contact);

  const supabase: SupabaseClient = requireSupabase();

  // Limite por contato e dia (arquitetura §10.3).
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const { data: todayMessages, error: countError } = await supabase
    .from('messages')
    .select('id')
    .eq('company_id', companyId)
    .eq('contact_id', input.contact.id)
    .eq('direction', 'outbound')
    .gte('created_at', todayStart.toISOString());
  if (countError) throw new Error(`Não foi possível verificar o limite diário: ${errorMessage(countError)}`);
  if ((todayMessages ?? []).length >= MAX_COMPANY_INITIATED_PER_CONTACT_PER_DAY) {
    throw new Error(
      `Limite atingido: já foram enviadas ${MAX_COMPANY_INITIATED_PER_CONTACT_PER_DAY} mensagens para ${input.contact.full_name} hoje.`,
    );
  }

  let body = input.body?.trim() ?? '';
  if (input.templateBody) {
    const rendered = renderTemplate(input.templateBody, input.variables ?? {});
    if (rendered.missing.length > 0) {
      throw new Error(
        `O modelo tem variáveis sem valor: ${rendered.missing.map((v) => `{{${v}}}`).join(', ')}. A mensagem não foi enfileirada.`,
      );
    }
    body = rendered.text;
  }
  if (!body) throw new Error('A mensagem não tem conteúdo.');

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
          : 'WhatsApp não configurado: sem credenciais da Meta. Mensagem salva em modo simulação, nunca enviada.',
      },
      created_by: null,
    })
    .select('*')
    .single();
  if (error) throw new Error(`Não foi possível enfileirar a mensagem: ${errorMessage(error)}`);
  return data as Message;
}

/**
 * Tenta o envio real de uma mensagem na fila. Sem configuração,
 * marca-a como 'simulated' SEM chamar nenhuma API.
 */
export async function dispatchQueuedMessage(
  companyId: string,
  message: Message,
  fetchImpl: typeof fetch = fetch,
): Promise<{ message: Message; result: SendResult }> {
  if (message.direction !== 'outbound') {
    throw new Error('Somente mensagens de saída podem ser enviadas.');
  }
  if (message.status !== 'queued' && message.status !== 'simulated') {
    throw new Error(`A mensagem não está mais na fila (estado: ${message.status}).`);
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
          reason: 'WhatsApp não configurado: sem credenciais da Meta. Mensagem salva em modo simulação, nunca enviada.',
        },
      })
      .eq('company_id', companyId)
      .eq('id', message.id)
      .select('*')
      .single();
    if (error) throw new Error(`Não foi possível atualizar a mensagem: ${errorMessage(error)}`);
    return { message: data as Message, result: { mode: 'simulated' } };
  }

  // Para enviar pela API é preciso o número do contato e o
  // nome do modelo; sem eles o envio real não é possível.
  const templateName = (message.metadata?.template_name as string | undefined) ?? null;
  const contactPhone = (message.metadata?.to as string | undefined) ?? null;
  if (!templateName || !contactPhone) {
    throw new Error(
      'A mensagem não tem modelo nem número de destino registrados: não pode ser enviada pela API. Complete-a na caixa de entrada.',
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
  if (error) throw new Error(`Não foi possível atualizar a mensagem: ${errorMessage(error)}`);
  return { message: data as Message, result };
}

/** Registra uma mensagem de entrada (recebida por webhook ou carregada manualmente). */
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
  if (error) throw new Error(`Não foi possível registrar a mensagem de entrada: ${errorMessage(error)}`);
  return data as Message;
}
