// ============================================================================
// Edge Function `ai-assistant` — SKELETON (Etapa 15)
//
// *** NO DESPLEGABLE SIN SECRETOS NI PROYECTO DE SUPABASE ***
// Este archivo es solo el esqueleto documentado de la función. No hace
// ninguna llamada real: sin secretos configurados responde 503 con un
// mensaje claro. NO finge ninguna respuesta de modelo.
//
// Contrato exacto (de src/features/ia/llm/provider.ts y
// src/features/ia/services/audit.ts):
//   Entrada (JSON): { question, dataSummary }
//     dataSummary: resumen de datos ya preparado por el asistente
//     local (nunca un volcado de la base).
//   Prompt del sistema (fijo):
//     «Eres un asistente de una inmobiliaria. Responde SOLO con los
//     datos que se te proporcionan. Si un dato no está en los datos
//     proporcionados, di que no lo tienes; nunca inventes valores,
//     clientes, fechas ni documentos. No tomes decisiones financieras,
//     contractuales ni judiciales: solo resume y sugiere acciones para
//     que una persona las apruebe.»
//   Llamada al proveedor:
//     POST {baseUrl}/chat/completions (contrato compatible con OpenAI)
//     Authorization: Bearer <LLM_API_KEY>
//     Cuerpo: { model, messages: [{ role: 'system', content },
//                                  { role: 'user', content: prompt }] }
//   Salida: { text, provider, model, provenance }
//     provenance: «Procedencia de los datos: esta respuesta se
//     construyó únicamente con datos reales de la empresa leídos de su
//     base de datos. Si un dato no estaba registrado, se indica como
//     desconocido; ningún valor fue inventado.»
//   Registro (única vía durable; el frontend no puede escribir en
//   audit_log por RLS):
//     INSERT en audit_log con action = 'view',
//     table_name = 'ai_assistant',
//     new_data = { question, mode, sources, suggested_action, approved }
//
// Secretos (panel de Supabase, nunca en el frontend ni en el repositorio):
//   LLM_PROVIDER, LLM_API_KEY, LLM_MODEL,
//   LLM_BASE_URL (opcional; por defecto la compatible con OpenAI)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (para escribir en audit_log).
//
// Privacidad: el prompt lleva solo el resumen necesario; los datos
// enviados no se usan para entrenar modelos salvo que el contrato con
// el proveedor lo garantice por escrito.
//
// Bloqueo: proveedor de LLM sin elegir (decisión 6 del plan, pendiente
// de Victor). Sin él, el asistente local sigue funcionando.
// ============================================================================

const DATA_PROVENANCE_NOTE =
  'Procedencia de los datos: esta respuesta se construyó únicamente con datos reales de la empresa leídos de su base de datos. Si un dato no estaba registrado, se indica como desconocido; ningún valor fue inventado.';

const NOT_CONFIGURED = {
  mode: 'not_configured',
  error:
    'ai-assistant es solo un esqueleto: falta elegir el proveedor de LLM y configurar sus credenciales (LLM_PROVIDER, LLM_API_KEY, LLM_MODEL). Ninguna respuesta de modelo se generó; usa el asistente local.',
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Solo POST.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const provider = Deno.env.get('LLM_PROVIDER');
  const apiKey = Deno.env.get('LLM_API_KEY');
  const model = Deno.env.get('LLM_MODEL');
  if (!provider || !apiKey || !model) {
    return new Response(JSON.stringify(NOT_CONFIGURED), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // SKELETON: la llamada a {baseUrl}/chat/completions, el prompt del
  // sistema fijo y el registro en audit_log (con service_role) se
  // implementan al desplegar. Hasta entonces, ninguna respuesta de
  // modelo se genera.
  const input = (await req.json()) as { question?: string; dataSummary?: string };
  void input;
  void DATA_PROVENANCE_NOTE;
  return new Response(
    JSON.stringify({
      mode: 'not_implemented',
      error:
        'ai-assistant todavía es un esqueleto: la llamada al proveedor de LLM no está implementada en este archivo. Ninguna respuesta de modelo se generó.',
    }),
    { status: 501, headers: { 'Content-Type': 'application/json' } },
  );
});
