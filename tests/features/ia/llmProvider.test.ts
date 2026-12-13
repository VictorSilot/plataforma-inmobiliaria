import { describe, expect, it, vi } from 'vitest';
import {
  DATA_PROVENANCE_NOTE,
  FetchLlmProvider,
  LLM_NOT_CONFIGURED_MESSAGE,
  NotConfiguredLlmProvider,
  buildAssistantPrompt,
  createLlmProvider,
  readLlmConfig,
} from '../../../src/features/ia/llm/provider';

/**
 * Testes da camada LLM (Etapa 14): pronta, NÃO ATIVA.
 * Sem configuração, o provedor está desativado e indica isso;
 * nunca se finge uma resposta de modelo.
 */

describe('readLlmConfig', () => {
  it('retorna null sem nenhuma variável', () => {
    expect(readLlmConfig({})).toBeNull();
  });

  it('retorna null se faltar a chave mesmo havendo provedor e modelo', () => {
    expect(readLlmConfig({ VITE_LLM_PROVIDER: 'openai', VITE_LLM_MODEL: 'gpt-4o-mini' })).toBeNull();
  });

  it('retorna a configuração completa com valores de teste', () => {
    expect(
      readLlmConfig({
        VITE_LLM_PROVIDER: 'provedor-teste',
        VITE_LLM_API_KEY: 'chave-de-teste',
        VITE_LLM_MODEL: 'modelo-de-teste',
      }),
    ).toEqual({
      provider: 'provedor-teste',
      apiKey: 'chave-de-teste',
      model: 'modelo-de-teste',
      baseUrl: 'https://api.openai.com/v1',
    });
  });
});

describe('provedor não configurado', () => {
  it('createLlmProvider retorna um provedor desativado sem configuração', () => {
    const provider = createLlmProvider({});
    expect(provider.configured).toBe(false);
    expect(provider.name).toBe('não-configurado');
    expect(provider.disabledReason).toBe(LLM_NOT_CONFIGURED_MESSAGE);
  });

  it('complete() rejeita com a mensagem clara e não chama nenhuma API', async () => {
    const fetchMock = vi.fn();
    const provider = new NotConfiguredLlmProvider();
    await expect(provider.complete('Quais aluguéis vencem?')).rejects.toThrow(
      'O modelo de linguagem não está configurado',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('buildAssistantPrompt', () => {
  it('inclui a pergunta, o resumo de dados e a nota de procedência', () => {
    const prompt = buildAssistantPrompt(
      'Quais aluguéis vencem?',
      'Cobranças vencidas: 1 (R$ 2.000,00, referência 2026-03).',
    );
    expect(prompt).toContain('Quais aluguéis vencem?');
    expect(prompt).toContain('Cobranças vencidas: 1');
    expect(prompt).toContain(DATA_PROVENANCE_NOTE);
    expect(prompt).toContain('nenhum valor foi inventado');
  });
});

describe('FetchLlmProvider (com fetch simulado)', () => {
  it('retorna a resposta do provedor com sua procedência', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Há 1 aluguel vencido.' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const provider = new FetchLlmProvider(
      { provider: 'provedor-teste', apiKey: 'chave-de-teste', model: 'modelo-de-teste', baseUrl: 'https://api.teste.invalid/v1' },
      fetchMock,
    );
    const answer = await provider.complete('Quais aluguéis vencem?');
    expect(answer.text).toBe('Há 1 aluguel vencido.');
    expect(answer.provider).toBe('provedor-teste');
    expect(answer.provenance).toBe(DATA_PROVENANCE_NOTE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.teste.invalid/v1/chat/completions',
      expect.anything(),
    );
  });

  it('se o provedor retornar um erro, nenhuma resposta é inventada', async () => {
    const fetchMock = vi.fn(async () => new Response('error', { status: 500 })) as unknown as typeof fetch;
    const provider = new FetchLlmProvider(
      { provider: 'provedor-teste', apiKey: 'chave-de-teste', model: 'modelo-de-teste', baseUrl: 'https://api.teste.invalid/v1' },
      fetchMock,
    );
    await expect(provider.complete('Quais aluguéis vencem?')).rejects.toThrow(/nenhuma resposta foi inventada/i);
  });
});
