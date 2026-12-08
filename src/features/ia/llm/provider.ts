/**
 * Capa LLM (Etapa 14) — lista, NO ACTIVA.
 *
 * El proveedor de LLM NO está elegido (decisión 6 del plan de
 * ejecución, pendiente de Victor) y NO existe ninguna clave de API en
 * el repositorio ni en este código. Esta capa es una interfaz
 * agnóstica al proveedor para que, cuando se elija, cambiar de
 * proveedor no obligue a reescribir los módulos que usan la IA
 * (arquitectura §11.3).
 *
 * CONFIGURACIÓN — solo variables de entorno (marcadores en
 * .env.example, SIN valores reales):
 *   VITE_LLM_PROVIDER   nombre del proveedor (p. ej. "openai")
 *   VITE_LLM_API_KEY    clave de API del proveedor
 *   VITE_LLM_MODEL      modelo (p. ej. "gpt-4o-mini")
 *   VITE_LLM_BASE_URL   URL base de la API (opcional; por defecto la
 *                       compatible con OpenAI)
 *
 * ESTADO "PROVEEDOR NO CONFIGURADO": si falta cualquiera de las tres
 * primeras variables, `createLlmProvider` devuelve un proveedor
 * deshabilitado cuyo `complete()` rechaza con un mensaje claro y
 * cuya bandera `configured` es false. La interfaz desactiva las
 * funciones LLM en ese estado y nunca finge una respuesta de modelo.
 *
 * PRIVACIDAD: el prompt se construye SOLO con el resumen de datos
 * necesario para la pregunta (nunca lotes completos de la base) y
 * lleva una nota explícita de procedencia de los datos en cada
 * respuesta. Los datos enviados no se usan para entrenar modelos
 * salvo que el contrato con el proveedor lo garantice por escrito
 * (criterio de selección, arquitectura §11.3).
 *
 * SEGURIDAD: el frontend NUNCA debe llamar al proveedor directamente
 * con la clave en producción: la llamada real pertenece a una Edge
 * Function (`ai-assistant`, arquitectura §11.3) que guarda la clave
 * como secreto de Supabase. Esta implementación basada en fetch existe
 * para que la interfaz y los tests sean verificables sin desplegar
 * nada, y para documentar el contrato exacto que la Edge Function
 * deberá cumplir. No se instala ningún SDK de proveedor.
 */

export interface LlmConfig {
  provider: string;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface LlmAnswer {
  text: string;
  provider: string;
  model: string;
  /** Nota de procedencia de los datos que se incluye en cada respuesta. */
  provenance: string;
}

export interface LlmProvider {
  readonly name: string;
  readonly configured: boolean;
  /** Motivo por el que está deshabilitado (null si está configurado). */
  readonly disabledReason: string | null;
  complete(prompt: string): Promise<LlmAnswer>;
}

export const LLM_NOT_CONFIGURED_MESSAGE =
  'El modelo de lenguaje no está configurado: falta elegir el proveedor de IA y configurar sus credenciales por variables de entorno. Mientras tanto, usa el asistente local, que responde con los datos reales de tu empresa.';

export const DATA_PROVENANCE_NOTE =
  'Procedencia de los datos: esta respuesta se construyó únicamente con datos reales de la empresa leídos de su base de datos. Si un dato no estaba registrado, se indica como desconocido; ningún valor fue inventado.';

/** Lee la configuración del LLM desde variables de entorno (o del registro que se le pase, para tests). */
export function readLlmConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): LlmConfig | null {
  const provider = env.VITE_LLM_PROVIDER?.trim();
  const apiKey = env.VITE_LLM_API_KEY?.trim();
  const model = env.VITE_LLM_MODEL?.trim();
  if (!provider || !apiKey || !model) return null;
  return {
    provider,
    apiKey,
    model,
    baseUrl: env.VITE_LLM_BASE_URL?.trim() || 'https://api.openai.com/v1',
  };
}

/** Proveedor deshabilitado: nunca llama a ninguna API y lo indica claramente. */
export class NotConfiguredLlmProvider implements LlmProvider {
  readonly name = 'no-configurado';
  readonly configured = false;
  readonly disabledReason: string = LLM_NOT_CONFIGURED_MESSAGE;

  async complete(_prompt: string): Promise<LlmAnswer> {
    throw new Error(LLM_NOT_CONFIGURED_MESSAGE);
  }
}

/**
 * Proveedor genérico basado en fetch, con el contrato de chat
 * completions compatible con OpenAI (`POST {baseUrl}/chat/completions`).
 * Otros proveedores necesitan un adaptador propio; este es el contrato
 * mínimo documentado para la Edge Function `ai-assistant`.
 */
export class FetchLlmProvider implements LlmProvider {
  readonly configured = true;
  readonly disabledReason = null;
  readonly name: string;

  constructor(
    private readonly config: LlmConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.name = config.provider;
  }

  async complete(prompt: string): Promise<LlmAnswer> {
    const response = await this.fetchImpl(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          {
            role: 'system',
            content:
              'Eres un asistente de una inmobiliaria. Responde SOLO con los datos que se te proporcionan. ' +
              'Si un dato no está en los datos proporcionados, di que no lo tienes; nunca inventes valores, ' +
              'clientes, fechas ni documentos. No tomes decisiones financieras, contractuales ni judiciales: ' +
              'solo resume y sugiere acciones para que una persona las apruebe.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`El proveedor de LLM devolvió un error (${response.status}). No se inventó ninguna respuesta.`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('El proveedor de LLM devolvió una respuesta vacía. No se inventó ninguna respuesta.');
    }
    return { text, provider: this.config.provider, model: this.config.model, provenance: DATA_PROVENANCE_NOTE };
  }
}

/** Devuelve el proveedor LLM según la configuración de entorno (deshabilitado si falta). */
export function createLlmProvider(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): LlmProvider {
  const config = readLlmConfig(env);
  if (!config) return new NotConfiguredLlmProvider();
  return new FetchLlmProvider(config, fetchImpl);
}

/**
 * Construye el prompt para el LLM con SOLO el resumen de datos
 * necesario para la pregunta, más la nota de procedencia.
 * `dataSummary` debe ser texto ya resumido por el asistente local
 * (nunca un volcado de la base).
 */
export function buildAssistantPrompt(question: string, dataSummary: string): string {
  return (
    `Pregunta del usuario: ${question}\n\n` +
    `Datos reales de la empresa (única fuente permitida):\n${dataSummary}\n\n` +
    `${DATA_PROVENANCE_NOTE}`
  );
}
