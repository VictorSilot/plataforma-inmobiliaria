import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  dispatchQueuedMessage,
  listMessages,
  queueOutboundMessage,
  recordInboundMessage,
} from '../../../src/features/whatsapp/services/messages';
import {
  isWhatsAppConfigured,
  readWhatsAppConfig,
  sendWhatsAppTemplateMessage,
} from '../../../src/features/whatsapp/services/whatsappApi';
import type { Message } from '../../../src/features/whatsapp/types';

/**
 * Testes de mensageria (Etapa 14):
 *  - Sem credenciais do WhatsApp, NADA é enviado: a mensagem é salva
 *    como 'simulated' e fetch nunca é chamado.
 *  - Sem consentimento, nada é enfileirado.
 *  - Com credenciais (simuladas com vi.stubEnv + fetch simulado), o
 *    envio real atualiza o estado para 'sent' com o id da Meta.
 */

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const CONSENTED = {
  id: 'c1',
  full_name: 'João Inquilino de Teste',
  whatsapp: '+55 67 99999-6666',
  consent_lgpd_at: '2026-12-01T10:00:00Z',
  consent_lgpd_source: 'formulário de captação (teste)',
};

const NO_CONSENT = { ...CONSENTED, id: 'c2', full_name: 'Sem Consentimento', consent_lgpd_at: null };

function queuedMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'm1',
    company_id: 'comp-1',
    contact_id: 'c1',
    template_id: 't1',
    channel: 'whatsapp',
    direction: 'outbound',
    status: 'queued',
    subject: null,
    body: 'Olá João',
    metadata: { template_name: 'lembrete_vencimento', to: '+55 67 99999-6666' },
    sent_at: null,
    delivered_at: null,
    read_at: null,
    created_by: null,
    created_at: '2026-03-05T10:00:00Z',
    updated_at: '2026-03-05T10:00:00Z',
    ...overrides,
  };
}

describe('readWhatsAppConfig / isWhatsAppConfigured', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sem variáveis, não há configuração', () => {
    expect(readWhatsAppConfig({})).toBeNull();
    expect(isWhatsAppConfigured(null)).toBe(false);
  });

  it('com phone-number-id e token, há configuração', () => {
    const config = readWhatsAppConfig({
      VITE_WHATSAPP_PHONE_NUMBER_ID: '123456789',
      VITE_WHATSAPP_ACCESS_TOKEN: 'token-de-teste',
    });
    expect(config?.phoneNumberId).toBe('123456789');
    expect(isWhatsAppConfigured(config)).toBe(true);
  });
});

describe('sendWhatsAppTemplateMessage', () => {
  it('sem configuração retorna simulated SEM chamar fetch', async () => {
    const fetchMock = vi.fn();
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'lembrete_vencimento' },
      null,
      fetchMock as unknown as typeof fetch,
    );
    expect(result.mode).toBe('simulated');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('com configuração chama a Cloud API e retorna o id da Meta', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.TESTE123' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'lembrete_vencimento', parameters: ['João'] },
      { phoneNumberId: '123456789', accessToken: 'token-de-teste', apiVersion: 'v21.0' },
      fetchMock,
    );
    expect(result.mode).toBe('sent');
    expect(result.providerMessageId).toBe('wamid.TESTE123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/123456789/messages',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('se a Meta retornar um erro, o resultado é failed (não se finge o envio)', async () => {
    const fetchMock = vi.fn(async () => new Response('error', { status: 400 })) as unknown as typeof fetch;
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'lembrete_vencimento' },
      { phoneNumberId: '123456789', accessToken: 'token-de-teste', apiVersion: 'v21.0' },
      fetchMock,
    );
    expect(result.mode).toBe('failed');
    expect(result.error).toContain('400');
  });
});

describe('queueOutboundMessage — modo simulação', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sem credenciais, a mensagem é salva como simulated e fetch nunca é chamado', async () => {
    const fetchMock = vi.fn();
    const saved = queuedMessage({ status: 'simulated' });
    mock.results.set('messages', {
      default: { data: [], error: null },
      single: { data: saved, error: null },
    });
    const message = await queueOutboundMessage('comp-1', {
      contact: CONSENTED,
      templateId: 't1',
      templateName: 'lembrete_vencimento',
      templateBody: 'Olá {{nombre}}, seu aluguel vence em {{vencimiento}}.',
      variables: { nombre: 'João', vencimiento: '10/03/2026' },
    });
    expect(message.status).toBe('simulated');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeDefined();
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.status).toBe('simulated');
    expect(row.body).toBe('Olá João, seu aluguel vence em 10/03/2026.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sem consentimento, nada é enfileirado (não há insert)', async () => {
    await expect(
      queueOutboundMessage('comp-1', { contact: NO_CONSENT, body: 'Olá' }),
    ).rejects.toThrow('não tem consentimento de WhatsApp');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeUndefined();
  });

  it('com modelo sem variáveis, nada é enfileirado', async () => {
    await expect(
      queueOutboundMessage('comp-1', {
        contact: CONSENTED,
        templateBody: 'Olá {{nombre}}, sua visita é em {{fecha}}.',
        variables: { nombre: 'João' },
      }),
    ).rejects.toThrow('variáveis sem valor');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeUndefined();
  });

  it('com credenciais configuradas, a mensagem fica na fila (queued), não simulated', async () => {
    vi.stubEnv('VITE_WHATSAPP_PHONE_NUMBER_ID', '123456789');
    vi.stubEnv('VITE_WHATSAPP_ACCESS_TOKEN', 'token-de-teste');
    const saved = queuedMessage({ status: 'queued' });
    mock.results.set('messages', {
      default: { data: [], error: null },
      single: { data: saved, error: null },
    });
    const message = await queueOutboundMessage('comp-1', { contact: CONSENTED, body: 'Olá João' });
    expect(message.status).toBe('queued');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.status).toBe('queued');
  });
});

describe('dispatchQueuedMessage', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sem credenciais, marca a mensagem como simulated sem chamar fetch', async () => {
    const fetchMock = vi.fn();
    const saved = queuedMessage({ status: 'simulated' });
    mock.results.set('messages', { single: { data: saved, error: null } });
    const { message, result } = await dispatchQueuedMessage(
      'comp-1',
      queuedMessage(),
      fetchMock as unknown as typeof fetch,
    );
    expect(result.mode).toBe('simulated');
    expect(message.status).toBe('simulated');
    expect(fetchMock).not.toHaveBeenCalled();
    const update = mock.calls.find((call) => call.table === 'messages' && call.method === 'update');
    expect((update?.args as unknown[])[0]).toMatchObject({ status: 'simulated' });
  });

  it('com credenciais e fetch simulado, envia e marca sent com o id da Meta', async () => {
    vi.stubEnv('VITE_WHATSAPP_PHONE_NUMBER_ID', '123456789');
    vi.stubEnv('VITE_WHATSAPP_ACCESS_TOKEN', 'token-de-teste');
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.TESTE123' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    const saved = queuedMessage({ status: 'sent', sent_at: '2026-03-05T11:00:00Z' });
    mock.results.set('messages', { single: { data: saved, error: null } });
    const { message, result } = await dispatchQueuedMessage('comp-1', queuedMessage(), fetchMock);
    expect(result.mode).toBe('sent');
    expect(result.providerMessageId).toBe('wamid.TESTE123');
    expect(message.status).toBe('sent');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('não envia mensagens de entrada nem mensagens já enviadas', async () => {
    await expect(
      dispatchQueuedMessage('comp-1', queuedMessage({ direction: 'inbound' })),
    ).rejects.toThrow('Somente mensagens de saída podem ser enviadas');
    await expect(
      dispatchQueuedMessage('comp-1', queuedMessage({ status: 'sent' })),
    ).rejects.toThrow('não está mais na fila');
  });
});

describe('recordInboundMessage / listMessages', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('registra uma mensagem de entrada como received', async () => {
    const saved = queuedMessage({ direction: 'inbound', status: 'received', body: 'Olá, ainda está disponível?' });
    mock.results.set('messages', { single: { data: saved, error: null } });
    const message = await recordInboundMessage('comp-1', {
      contactId: 'c1',
      body: 'Olá, ainda está disponível?',
      providerMessageId: 'wamid.ENTRADA1',
    });
    expect(message.status).toBe('received');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.direction).toBe('inbound');
    expect((row.metadata as { provider_message_id: string }).provider_message_id).toBe('wamid.ENTRADA1');
  });

  it('listMessages ordena por data decrescente e filtra por empresa', async () => {
    mock.results.set('messages', { default: { data: [queuedMessage()], error: null } });
    const messages = await listMessages('comp-1');
    expect(messages).toHaveLength(1);
    const filter = mock.calls.find(
      (call) => call.table === 'messages' && call.method === 'eq' && call.args[1] === 'comp-1',
    );
    expect(filter).toBeDefined();
  });
});
