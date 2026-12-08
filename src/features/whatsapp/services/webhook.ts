/**
 * Webhook entrante de WhatsApp — STUB DE SERVIDOR (Etapa 14).
 *
 * ESTADO: documentado, NO desplegado. La recepción real de mensajes
 * de WhatsApp necesita un backend que Meta pueda llamar: una Edge
 * Function de Supabase (`whatsapp-webhook`) con la URL registrada en
 * la aplicación de Meta y el token de verificación guardado como
 * secreto (arquitectura §10). Este archivo documenta el contrato
 * exacto que esa función deberá cumplir y aporta las funciones puras
 * (verificación del handshake y parseo del payload) para que la
 * Etapa 15 las reutilice sin reescribirlas.
 *
 * QUÉ FALTA PARA ACTIVARLO (decisión 4 del plan, pendiente de Victor):
 *  1. Crear la cuenta de WhatsApp Business y completar la verificación
 *     de Meta (empresa, número dedicado, perfil comercial).
 *  2. Desplegar la Edge Function `whatsapp-webhook` con el secreto
 *     WHATSAPP_VERIFY_TOKEN (nunca en el frontend ni en el repositorio).
 *  3. Registrar la URL del webhook en Meta y suscribirse a los eventos
 *     `messages` (entrantes) y `message_status` (entregas/lecturas).
 *  4. Conectar el registro entrante con el contacto por su número de
 *     WhatsApp (contacts.whatsapp) y con la operación vinculada.
 *
 * SEGURIDAD: el token de verificación NUNCA se escribe en el frontend
 * ni se compara aquí con un valor real; `verifyWebhookHandshake`
 * recibe el token esperado como argumento (en producción lo lee la
 * Edge Function de sus secretos).
 */

export interface WebhookHandshakeQuery {
  'hub.mode'?: string;
  'hub.verify_token'?: string;
  'hub.challenge'?: string;
}

/**
 * Handshake de verificación de Meta (GET del webhook).
 * Devuelve el `hub.challenge` solo si mode = 'subscribe' y el token
 * coincide; en cualquier otro caso devuelve null (Meta rechaza el
 * webhook). Función pura, probada en tests.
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
  /** Número del remitente en formato internacional. */
  from: string;
  /** Texto del mensaje (solo mensajes de tipo texto en esta etapa). */
  text: string | null;
  /** id del mensaje en Meta (wamid.…). */
  providerMessageId: string;
  /** Instante del mensaje (ISO). */
  timestamp: string;
}

/**
 * Extrae los mensajes de texto entrantes de un payload de webhook de
 * Meta (estructura entry[].changes[].value.messages[]). Ignora los
 * eventos que no son mensajes de texto (estados, imágenes, etc.) y
 * los payloads malformados: nunca lanza.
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
