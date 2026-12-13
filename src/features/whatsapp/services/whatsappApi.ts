/**
 * Cliente da API do WhatsApp Business Cloud (Meta) — Etapa 14.
 *
 * CONFIGURAÇÃO — somente variáveis de ambiente (marcadores em
 * .env.example, SEM valores reais):
 *   VITE_WHATSAPP_PHONE_NUMBER_ID  id do número do WhatsApp Business
 *   VITE_WHATSAPP_ACCESS_TOKEN     token de acesso da Meta
 *   VITE_WHATSAPP_API_VERSION      versão da API (opcional, por
 *                                  padrão "v21.0")
 *
 * MODO SIMULAÇÃO: sem configuração, `sendWhatsAppTemplateMessage`
 * NÃO chama nenhuma API e retorna { mode: 'simulated' }. A camada de
 * serviço (services/messages.ts) salva então a mensagem com
 * status = 'simulated'. NUNCA se finge um envio.
 *
 * SEGURANÇA — ler antes de usar em produção: o token da Meta não
 * deve viver no frontend. A chamada real pertence a uma Edge
 * Function (`whatsapp-send`, arquitetura §10) que guarda o token
 * como segredo do Supabase e aplica os limites por contato e dia
 * (máx. 3 mensagens iniciadas pela empresa por contato e por dia,
 * arquitetura §10.3). Este cliente baseado em fetch existe para a
 * lógica de envio e seus testes serem verificáveis sem implantar nada,
 * e documenta o contrato exato (endpoint, corpo e resposta) que
 * a Edge Function deverá cumprir. Nenhum SDK é instalado.
 */
export interface WhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

export type SendMode = 'sent' | 'failed' | 'simulated';

export interface SendResult {
  mode: SendMode;
  /** id da mensagem retornado pela Meta (somente quando mode = 'sent'). */
  providerMessageId?: string;
  error?: string;
}

export interface TemplateMessageInput {
  /** Número do destinatário em formato internacional, p. ex. +55 67 99999-0000. */
  to: string;
  templateName: string;
  /** Idioma do modelo aprovado (por padrão, português brasileiro). */
  languageCode?: string;
  /** Parâmetros do modelo, em ordem ({{1}}, {{2}}…). */
  parameters?: string[];
}

/** Lê a configuração do WhatsApp a partir de variáveis de ambiente (ou do registro que lhe for passado, para testes). */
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
 * Envia uma mensagem de modelo pela API do WhatsApp Business Cloud.
 * Sem configuração retorna { mode: 'simulated' } SEM chamar fetch.
 * Com configuração, faz POST para graph.facebook.com e retorna o id
 * da Meta ou o erro. Nunca lança por falta de configuração.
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
          language: { code: input.languageCode ?? 'pt_BR' },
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
      return { mode: 'failed', error: `A Meta retornou um erro (${response.status}).` };
    }
    const payload = (await response.json()) as { messages?: Array<{ id?: string }> };
    const providerMessageId = payload.messages?.[0]?.id;
    if (!providerMessageId) {
      return { mode: 'failed', error: 'A Meta não retornou o id da mensagem.' };
    }
    return { mode: 'sent', providerMessageId };
  } catch (error) {
    return {
      mode: 'failed',
      error: error instanceof Error ? error.message : 'Erro de rede ao chamar a API do WhatsApp.',
    };
  }
}
