// ============================================================================
// Edge Function `whatsapp-webhook` — SKELETON (Etapa 15)
//
// *** NO DESPLEGABLE SIN SECRETOS NI PROYECTO DE SUPABASE ***
// Este archivo es solo el esqueleto documentado de la función. El
// handshake de verificación y el parseo del payload son las funciones
// puras de src/features/whatsapp/services/webhook.ts (probadas en la
// Etapa 14); lo que falta — registrar los mensajes entrantes en
// `messages` y conectarlos con el contacto — se implementa al
// desplegar. Sin secretos, la función rechaza todas las peticiones.
//
// Contrato exacto (de src/features/whatsapp/services/webhook.ts):
//   GET (handshake de Meta):
//     Query: hub.mode, hub.verify_token, hub.challenge.
//     Devuelve hub.challenge solo si mode = 'subscribe' y el token
//     coincide con WHATSAPP_VERIFY_TOKEN; en cualquier otro caso,
//     rechaza (403).
//   POST (eventos de Meta):
//     Payload: entry[].changes[].value.messages[].
//     Extrae solo mensajes de texto (type = 'text') con remitente
//     (from), id de Meta (id) y fecha (timestamp, en segundos).
//     Ignora estados, imágenes y payloads malformados sin lanzar.
//   Después del parseo:
//     Registrar cada mensaje en `messages` (dirección 'inbound',
//     estado 'received') y conectarlo con el contacto por su número
//     (contacts.whatsapp) y con la operación vinculada.
//
// Secreto (panel de Supabase, nunca en el frontend ni en el repositorio):
//   WHATSAPP_VERIFY_TOKEN
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (para escribir en `messages`).
//
// Registro en Meta: registrar la URL de la función en la aplicación de
// Meta y suscribirse a los eventos `messages` (entrantes) y
// `message_status` (entregas/lecturas).
//
// Bloqueo: sin cuenta de WhatsApp Business verificada por Meta
// (decisión 4 del plan, pendiente de Victor), no hay webhook que registrar.
// ============================================================================

const NOT_CONFIGURED = new Response(
  JSON.stringify({
    error:
      'whatsapp-webhook es solo un esqueleto: falta el secreto WHATSAPP_VERIFY_TOKEN y el proyecto de Supabase. Ningún mensaje se procesó.',
  }),
  { status: 503, headers: { 'Content-Type': 'application/json' } },
);

Deno.serve(async (req: Request): Promise<Response> => {
  const verifyToken = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
  if (!verifyToken) return NOT_CONFIGURED;

  const url = new URL(req.url);

  // Handshake de verificación de Meta (GET).
  if (req.method === 'GET') {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token === verifyToken && challenge) {
      return new Response(challenge, { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'Verificación rechazada.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Solo GET (handshake) o POST (eventos).' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // SKELETON: el parseo (parseInboundWebhook) y el registro en
  // `messages` con service_role se implementan al desplegar. Hasta
  // entonces, ningún mensaje entrante se procesa.
  void (await req.json().catch(() => null));
  return new Response(
    JSON.stringify({
      error:
        'whatsapp-webhook todavía es un esqueleto: el registro de mensajes entrantes no está implementado en este archivo. Ningún mensaje se procesó.',
    }),
    { status: 501, headers: { 'Content-Type': 'application/json' } },
  );
});
