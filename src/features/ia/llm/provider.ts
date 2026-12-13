/**
 * Camada LLM (Etapa 14) — pronta, NÃO ATIVA.
 *
 * O provedor de LLM NÃO foi escolhido (decisão 6 do plano de
 * execução, pendente de Victor) e NÃO existe nenhuma chave de API no
 * repositório nem neste código. Esta camada é uma interface
 * agnóstica ao provedor para que, quando ele for escolhido, trocar de
 * provedor não obrigue a reescrever os módulos que usam a IA
 * (arquitetura §11.3).
 *
 * CONFIGURAÇÃO — somente variáveis de ambiente (marcadores em
 * .env.example, SEM valores reais):
 *   VITE_LLM_PROVIDER   nome do provedor (p. ex. "openai")
 *   VITE_LLM_API_KEY    chave de API do provedor
 *   VITE_LLM_MODEL      modelo (p. ex. "gpt-4o-mini")
 *   VITE_LLM_BASE_URL   URL base da API (opcional; por padrão a
 *                       compatível com OpenAI)
 *
 * ESTADO "PROVEDOR NÃO CONFIGURADO": se faltar qualquer uma das três
 * primeiras variáveis, `createLlmProvider` retorna um provedor
 * desativado cujo `complete()` rejeita com uma mensagem clara e
 * cuja flag `configured` é false. A interface desativa as
 * funções LLM nesse estado e nunca finge uma resposta de modelo.
 *
 * PRIVACIDADE: o prompt é construído SOMENTE com o resumo de dados
 * necessário para a pergunta (nunca lotes completos da base) e
 * leva uma nota explícita de procedência dos dados em cada
 * resposta. Os dados enviados não são usados para treinar modelos
 * salvo se o contrato com o provedor garantir isso por escrito
 * (critério de seleção, arquitetura §11.3).
 *
 * SEGURANÇA: o frontend NUNCA deve chamar o provedor diretamente
 * com a chave em produção: a chamada real pertence a uma Edge
 * Function (`ai-assistant`, arquitetura §11.3) que guarda a chave
 * como segredo do Supabase. Esta implementação baseada em fetch existe
 * para a interface e os testes serem verificáveis sem implantar
 * nada, e para documentar o contrato exato que a Edge Function
 * deverá cumprir. Nenhum SDK de provedor é instalado.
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
  /** Nota de procedência dos dados incluída em cada resposta. */
  provenance: string;
}

export interface LlmProvider {
  readonly name: string;
  readonly configured: boolean;
  /** Motivo pelo qual está desativado (null se estiver configurado). */
  readonly disabledReason: string | null;
  complete(prompt: string): Promise<LlmAnswer>;
}

export const LLM_NOT_CONFIGURED_MESSAGE =
  'O modelo de linguagem não está configurado: falta escolher o provedor de IA e configurar suas credenciais por variáveis de ambiente. Enquanto isso, use o assistente local, que responde com os dados reais da sua empresa.';

export const DATA_PROVENANCE_NOTE =
  'Procedência dos dados: esta resposta foi construída unicamente com dados reais da empresa lidos do seu banco de dados. Se um dado não estava registrado, ele é indicado como desconhecido; nenhum valor foi inventado.';

/** Lê a configuração do LLM a partir de variáveis de ambiente (ou do registro que lhe for passado, para testes). */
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

/** Provedor desativado: nunca chama nenhuma API e indica isso claramente. */
export class NotConfiguredLlmProvider implements LlmProvider {
  readonly name = 'não-configurado';
  readonly configured = false;
  readonly disabledReason: string = LLM_NOT_CONFIGURED_MESSAGE;

  async complete(_prompt: string): Promise<LlmAnswer> {
    throw new Error(LLM_NOT_CONFIGURED_MESSAGE);
  }
}

/**
 * Provedor genérico baseado em fetch, com o contrato de chat
 * completions compatível com OpenAI (`POST {baseUrl}/chat/completions`).
 * Outros provedores precisam de um adaptador próprio; este é o contrato
 * mínimo documentado para a Edge Function `ai-assistant`.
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
              'Você é um assistente de uma imobiliária. Responda SOMENTE com os dados que lhe são fornecidos. ' +
              'Se um dado não estiver nos dados fornecidos, diga que não o tem; nunca invente valores, ' +
              'clientes, datas nem documentos. Não tome decisões financeiras, contratuais nem judiciais: ' +
              'apenas resuma e sugira ações para uma pessoa aprovar.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`O provedor de LLM retornou um erro (${response.status}). Nenhuma resposta foi inventada.`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('O provedor de LLM retornou uma resposta vazia. Nenhuma resposta foi inventada.');
    }
    return { text, provider: this.config.provider, model: this.config.model, provenance: DATA_PROVENANCE_NOTE };
  }
}

/** Retorna o provedor LLM conforme a configuração de ambiente (desativado se faltar). */
export function createLlmProvider(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): LlmProvider {
  const config = readLlmConfig(env);
  if (!config) return new NotConfiguredLlmProvider();
  return new FetchLlmProvider(config, fetchImpl);
}

/**
 * Constrói o prompt para o LLM com SOMENTE o resumo de dados
 * necessário para a pergunta, mais a nota de procedência.
 * `dataSummary` deve ser texto já resumido pelo assistente local
 * (nunca um despejo da base).
 */
export function buildAssistantPrompt(question: string, dataSummary: string): string {
  return (
    `Pergunta do usuário: ${question}\n\n` +
    `Dados reais da empresa (única fonte permitida):\n${dataSummary}\n\n` +
    `${DATA_PROVENANCE_NOTE}`
  );
}
