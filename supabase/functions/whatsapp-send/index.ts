// ============================================================================
// Edge Function `whatsapp-send` — SKELETON (Etapa 15)
//
// *** NO DESPLEGABLE SIN SECRETOS NI PROYECTO DE SUPABASE ***
// Este archivo es solo el esqueleto documentado de la función. No hace
// ninguna llamada real: sin secretos configurados responde 503 con un
// mensaje claro. NO finge ningún envío.
//
// Contrato exacto (de src/features/whatsapp/services/whatsappApi.ts):
//   Entrada (JSON):  { to, templateName, languageCode?, parameters?[] }
//     to:            número del destinatario en formato internacional
//     templateName:  nombre de la plantilla aprobada en Meta
//     languageCode:  idioma de la plantilla (por defecto 'es')
//     parameters:    parámetros de la plantilla, en orden ({{1}}, {{2}}…)
//   Llamada a Meta:
//     POST https://graph.facebook.com/{apiVersion}/{phoneNumberId}/messages
//     Authorization: Bearer <WHATSAPP_ACCESS_TOKEN>
//     Cuerpo: { messaging_product: 'whatsapp', recipient_type: 'individual',
//               to, type: 'template',
//               template: { name, language: { code },
//                           components: [{ type: 'body',
//                                          parameters: [{ type: 'text', text }] }] } }
//   Salida: { mode: 'sent', providerMessageId } o { mode: 'failed', error }
//
// Secretos (panel de Supabase, nunca en el repositorio):
//   WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN,
//   WHATSAPP_API_VERSION (opcional, por defecto 'v21.0')
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (para registrar el envío
//   en `messages` con su providerMessageId).
//
// Reglas que debe aplicar el servidor antes de enviar:
//   * Límite de 3 mensajes iniciados por la empresa por contacto y día.
//   * Solo enviar con consentimiento registrado (contacts.consent_lgpd_at).
//   * Registrar cada envío en `messages` con su providerMessageId.
//   * El token de Meta nunca vive en el frontend.
//
// Bloqueo: sin cuenta de WhatsApp Business verificada por Meta
// (decisión 4 del plan, pendiente de Victor), la función no puede
// enviar nada.
// ============================================================================

interface TemplateMessageInput {
  to: string;
  templateName: string;
  languageCode?: string;
  parameters?: string[];
}

const NOT_CONFIGURED = {
  mode: 'not_configured',
  error:
    'whatsapp-send es solo un esqueleto: faltan los secretos de WhatsApp Business (WHATSAPP_PHONE_NUMBER_ID y WHATSAPP_ACCESS_TOKEN) y el proyecto de Supabase. Ningún mensaje se envió.',
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Solo POST.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId || !accessToken) {
    return new Response(JSON.stringify(NOT_CONFIGURED), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // SKELETON: la llamada real a graph.facebook.com y el registro en
  // `messages` (con service_role) se implementan al desplegar, con los
  // límites por contacto/día y la puerta de consentimiento. Hasta
  // entonces, la función no envía nada.
  const input = (await req.json()) as TemplateMessageInput;
  void input;
  return new Response(
    JSON.stringify({
      mode: 'not_implemented',
      error:
        'whatsapp-send todavía es un esqueleto: la llamada a Meta no está implementada en este archivo. Ningún mensaje se envió.',
    }),
    { status: 501, headers: { 'Content-Type': 'application/json' } },
  );
});
