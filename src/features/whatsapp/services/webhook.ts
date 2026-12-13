/**
 * Webhook de entrada do WhatsApp — STUB DE SERVIDOR (Etapa 14).
 *
 * ESTADO: documentado, NÃO implantado. O recebimento real de mensagens
 * do WhatsApp precisa de um backend que a Meta possa chamar: uma Edge
 * Function do Supabase (`whatsapp-webhook`) com a URL registrada no
 * aplicativo da Meta e o token de verificação guardado como
 * segredo (arquitetura §10). Este arquivo documenta o contrato
 * exato que essa função deverá cumprir e fornece as funções puras
 * (verificação do handshake e parsing do payload) para a
 * Etapa 15 reutilizá-las sem reescrevê-las.
 *
 * O QUE FALTA PARA ATIVÁ-LO (decisão 4 do plano, pendente de Victor):
 *  1. Criar a conta do WhatsApp Business e concluir a verificação
 *     da Meta (empresa, número dedicado, perfil comercial).
 *  2. Implantar a Edge Function `whatsapp-webhook` com o segredo
 *     WHATSAPP_VERIFY_TOKEN (nunca no frontend nem no repositório).
 *  3. Registrar a URL do webhook na Meta e assinar os eventos
 *     `messages` (de entrada) e `message_status` (entregas/leituras).
 *  4. Conectar o registro de entrada com o contato pelo seu número de
 *     WhatsApp (contacts.whatsapp) e com a operação vinculada.
 *
 * SEGURANÇA: o token de verificação NUNCA é escrito no frontend
 * nem comparado aqui com um valor real; `verifyWebhookHandshake`
 * recebe o token esperado como argumento (em produção a Edge Function
 * o lê dos seus segredos).
 */

export interface WebhookHandshakeQuery {
  'hub.mode'?: string;
  'hub.verify_token'?: string;
  'hub.challenge'?: string;
}

/**
 * Handshake de verificação da Meta (GET do webhook).
 * Retorna o `hub.challenge` somente se mode = 'subscribe' e o token
 * coincidir; em qualquer outro caso retorna null (a Meta rejeita o
 * webhook). Função pura, testada em testes.
 */
export function verifyWebhookHandshake(
  query: WebhookHandshakeQuery,
  expectedVerifyToken: string,
): string | null {
  if (query['hub.mode'] !== 'subscribe') return null;
  if (!query['hub.verify_token'] || query['hub.verify_token'] !== expectedVerifyToken) return null;
  if (!query['hub.challenge']) return null;
  return query['hub.challenge'];
}

export interface InboundWhatsAppEvent {
  /** Número do remetente em formato internacional. */
  from: string;
  /** Texto da mensagem (somente mensagens do tipo texto nesta etapa). */
  text: string | null;
  /** id da mensagem na Meta (wamid.…). */
  providerMessageId: string;
  /** Instante da mensagem (ISO). */
  timestamp: string;
}

/**
 * Extrai as mensagens de texto de entrada de um payload de webhook da
 * Meta (estrutura entry[].changes[].value.messages[]). Ignora os
 * eventos que não são mensagens de texto (estados, imagens etc.) e
 * os payloads malformados: nunca lança.
 */
export function parseInboundWebhook(payload: unknown): InboundWhatsAppEvent[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const entries = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entries)) return [];
  const events: InboundWhatsAppEvent[] = [];
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: unknown }).value;
      if (typeof value !== 'object' || value === null) continue;
      const messages = (value as { messages?: unknown }).messages;
      if (!Array.isArray(messages)) continue;
      for (const message of messages) {
        if (typeof message !== 'object' || message === null) continue;
        const typed = message as { from?: unknown; id?: unknown; timestamp?: unknown; type?: unknown; text?: { body?: unknown } };
        if (typed.type !== 'text' || typeof typed.from !== 'string' || typeof typed.id !== 'string') continue;
        const seconds = Number(typed.timestamp);
        events.push({
          from: typed.from,
          text: typeof typed.text?.body === 'string' ? typed.text.body : null,
          providerMessageId: typed.id,
          timestamp: Number.isFinite(seconds)
            ? new Date(seconds * 1000).toISOString()
            : new Date().toISOString(),
        });
      }
    }
  }
  return events;
}
