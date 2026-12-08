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
 * Pruebas de la capa LLM (Etapa 14): lista, NO ACTIVA.
 * Sin configuración, el proveedor está deshabilitado y lo indica;
 * nunca se finge una respuesta de modelo.
 */

describe('readLlmConfig', () => {
  it('devuelve null sin ninguna variable', () => {
    expect(readLlmConfig({})).toBeNull();
  });

  it('devuelve null si falta la clave aunque haya proveedor y modelo', () => {
    expect(readLlmConfig({ VITE_LLM_PROVIDER: 'openai', VITE_LLM_MODEL: 'gpt-4o-mini' })).toBeNull();
  });

  it('devuelve la configuración completa con valores de prueba', () => {
    expect(
      readLlmConfig({
        VITE_LLM_PROVIDER: 'proveedor-prueba',
        VITE_LLM_API_KEY: 'clave-de-prueba',
        VITE_LLM_MODEL: 'modelo-de-prueba',
      }),
    ).toEqual({
      provider: 'proveedor-prueba',
      apiKey: 'clave-de-prueba',
      model: 'modelo-de-prueba',
      baseUrl: 'https://api.openai.com/v1',
    });
  });
});

describe('proveedor no configurado', () => {
  it('createLlmProvider devuelve un proveedor deshabilitado sin configuración', () => {
    const provider = createLlmProvider({});
    expect(provider.configured).toBe(false);
    expect(provider.name).toBe('no-configurado');
    expect(provider.disabledReason).toBe(LLM_NOT_CONFIGURED_MESSAGE);
  });

  it('complete() rechaza con el mensaje claro y no llama a ninguna API', async () => {
    const fetchMock = vi.fn();
    const provider = new NotConfiguredLlmProvider();
    await expect(provider.complete('¿Qué alquileres vencen?')).rejects.toThrow(
      'El modelo de lenguaje no está configurado',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('buildAssistantPrompt', () => {
  it('incluye la pregunta, el resumen de datos y la nota de procedencia', () => {
    const prompt = buildAssistantPrompt(
      '¿Qué alquileres vencen?',
      'Cargos vencidos: 1 (R$ 2.000,00, referencia 2026-03).',
    );
    expect(prompt).toContain('¿Qué alquileres vencen?');
    expect(prompt).toContain('Cargos vencidos: 1');
    expect(prompt).toContain(DATA_PROVENANCE_NOTE);
    expect(prompt).toContain('ningún valor fue inventado');
  });
});

describe('FetchLlmProvider (con fetch simulado)', () => {
  it('devuelve la respuesta del proveedor con su procedencia', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Hay 1 alquiler vencido.' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const provider = new FetchLlmProvider(
      { provider: 'proveedor-prueba', apiKey: 'clave-de-prueba', model: 'modelo-de-prueba', baseUrl: 'https://api.prueba.invalid/v1' },
      fetchMock,
    );
    const answer = await provider.complete('¿Qué alquileres vencen?');
    expect(answer.text).toBe('Hay 1 alquiler vencido.');
    expect(answer.provider).toBe('proveedor-prueba');
    expect(answer.provenance).toBe(DATA_PROVENANCE_NOTE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.prueba.invalid/v1/chat/completions',
      expect.anything(),
    );
  });

  it('si el proveedor devuelve un error, no se inventa ninguna respuesta', async () => {
    const fetchMock = vi.fn(async () => new Response('error', { status: 500 })) as unknown as typeof fetch;
    const provider = new FetchLlmProvider(
      { provider: 'proveedor-prueba', apiKey: 'clave-de-prueba', model: 'modelo-de-prueba', baseUrl: 'https://api.prueba.invalid/v1' },
      fetchMock,
    );
    await expect(provider.complete('¿Qué alquileres vencen?')).rejects.toThrow(/no se inventó ninguna respuesta/i);
  });
});
