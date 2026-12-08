/**
 * Cliente de la API de WhatsApp Business Cloud (Meta) — Etapa 14.
 *
 * CONFIGURACIÓN — solo variables de entorno (marcadores en
 * .env.example, SIN valores reales):
 *   VITE_WHATSAPP_PHONE_NUMBER_ID  id del número de WhatsApp Business
 *   VITE_WHATSAPP_ACCESS_TOKEN     token de acceso de Meta
 *   VITE_WHATSAPP_API_VERSION      versión de la API (opcional, por
 *                                  defecto "v21.0")
 *
 * MODO SIMULACIÓN: sin configuración, `sendWhatsAppTemplateMessage`
 * NO llama a ninguna API y devuelve { mode: 'simulated' }. La capa de
 * servicio (services/messages.ts) guarda entonces el mensaje con
 * status = 'simulated'. NUNCA se finge un envío.
 *
 * SEGURIDAD — leer antes de usar en producción: el token de Meta no
 * debe vivir en el frontend. La llamada real pertenece a una Edge
 * Function (`whatsapp-send`, arquitectura §10) que guarda el token
 * como secreto de Supabase y aplica los límites por contacto y día
 * (máx. 3 mensajes iniciados por la empresa por contacto y por día,
 * arquitectura §10.3). Este cliente basado en fetch existe para que
 * la lógica de envío y sus tests sean verificables sin desplegar nada,
 * y documenta el contrato exacto (endpoint, cuerpo y respuesta) que
 * la Edge Function deberá cumplir. No se instala ningún SDK.
 */
export interface WhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

export type SendMode = 'sent' | 'failed' | 'simulated';

export interface SendResult {
  mode: SendMode;
  /** id del mensaje devuelto por Meta (solo cuando mode = 'sent'). */
  providerMessageId?: string;
  error?: string;
}

export interface TemplateMessageInput {
  /** Número del destinatario en formato internacional, p. ej. +55 67 99999-0000. */
  to: string;
  templateName: string;
  /** Idioma de la plantilla aprobada (por defecto, español). */
  languageCode?: string;
  /** Parámetros de la plantilla, en orden ({{1}}, {{2}}…). */
  parameters?: string[];
}

/** Lee la configuración de WhatsApp desde variables de entorno (o del registro que se le pase, para tests). */
export function readWhatsAppConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): WhatsAppConfig | null {
  const phoneNumberId = env.VITE_WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = env.VITE_WHATSAPP_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !accessToken) return null;
  return {
    phoneNumberId,
    accessToken,
    apiVersion: env.VITE_WHATSAPP_API_VERSION?.trim() || 'v21.0',
  };
}

export function isWhatsAppConfigured(
  config: WhatsAppConfig | null = readWhatsAppConfig(),
): boolean {
  return config !== null;
}

/**
 * Envía un mensaje de plantilla por la API de WhatsApp Business Cloud.
 * Sin configuración devuelve { mode: 'simulated' } SIN llamar a fetch.
 * Con configuración, hace POST a graph.facebook.com y devuelve el id
 * de Meta o el error. Nunca lanza por falta de configuración.
 */
export async function sendWhatsAppTemplateMessage(
  input: TemplateMessageInput,
  config: WhatsAppConfig | null = readWhatsAppConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!config) {
    return { mode: 'simulated' };
  }
  const url = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: input.to,
        type: 'template',
        template: {
          name: input.templateName,
          language: { code: input.languageCode ?? 'es' },
          components: [
            {
              type: 'body',
              parameters: (input.parameters ?? []).map((text) => ({ type: 'text', text })),
            },
          ],
        },
      }),
    });
    if (!response.ok) {
      return { mode: 'failed', error: `Meta devolvió un error (${response.status}).` };
    }
    const payload = (await response.json()) as { messages?: Array<{ id?: string }> };
    const providerMessageId = payload.messages?.[0]?.id;
    if (!providerMessageId) {
      return { mode: 'failed', error: 'Meta no devolvió el id del mensaje.' };
    }
    return { mode: 'sent', providerMessageId };
  } catch (error) {
    return {
      mode: 'failed',
      error: error instanceof Error ? error.message : 'Error de red al llamar a la API de WhatsApp.',
    };
  }
}
