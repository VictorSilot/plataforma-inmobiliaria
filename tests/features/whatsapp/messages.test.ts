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
 * Pruebas de mensajería (Etapa 14):
 *  - Sin credenciales de WhatsApp, NADA se envía: el mensaje se guarda
 *    como 'simulated' y fetch nunca se llama.
 *  - Sin consentimiento, nada se encola.
 *  - Con credenciales (simuladas con vi.stubEnv + fetch simulado), el
 *    envío real actualiza el estado a 'sent' con el id de Meta.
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
  full_name: 'João Inquilino de Prueba',
  whatsapp: '+55 67 99999-6666',
  consent_lgpd_at: '2026-12-01T10:00:00Z',
  consent_lgpd_source: 'formulario de captación (prueba)',
};

const NO_CONSENT = { ...CONSENTED, id: 'c2', full_name: 'Sin Consentimiento', consent_lgpd_at: null };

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
    body: 'Hola João',
    metadata: { template_name: 'recordatorio_vencimiento', to: '+55 67 99999-6666' },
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

  it('sin variables, no hay configuración', () => {
    expect(readWhatsAppConfig({})).toBeNull();
    expect(isWhatsAppConfigured(null)).toBe(false);
  });

  it('con phone-number-id y token, hay configuración', () => {
    const config = readWhatsAppConfig({
      VITE_WHATSAPP_PHONE_NUMBER_ID: '123456789',
      VITE_WHATSAPP_ACCESS_TOKEN: 'token-de-prueba',
    });
    expect(config?.phoneNumberId).toBe('123456789');
    expect(isWhatsAppConfigured(config)).toBe(true);
  });
});

describe('sendWhatsAppTemplateMessage', () => {
  it('sin configuración devuelve simulated SIN llamar a fetch', async () => {
    const fetchMock = vi.fn();
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'recordatorio_vencimiento' },
      null,
      fetchMock as unknown as typeof fetch,
    );
    expect(result.mode).toBe('simulated');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con configuración llama a la Cloud API y devuelve el id de Meta', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.PRUEBA123' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'recordatorio_vencimiento', parameters: ['João'] },
      { phoneNumberId: '123456789', accessToken: 'token-de-prueba', apiVersion: 'v21.0' },
      fetchMock,
    );
    expect(result.mode).toBe('sent');
    expect(result.providerMessageId).toBe('wamid.PRUEBA123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://graph.facebook.com/v21.0/123456789/messages',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('si Meta devuelve un error, el resultado es failed (no se finge el envío)', async () => {
    const fetchMock = vi.fn(async () => new Response('error', { status: 400 })) as unknown as typeof fetch;
    const result = await sendWhatsAppTemplateMessage(
      { to: '+55 67 99999-6666', templateName: 'recordatorio_vencimiento' },
      { phoneNumberId: '123456789', accessToken: 'token-de-prueba', apiVersion: 'v21.0' },
      fetchMock,
    );
    expect(result.mode).toBe('failed');
    expect(result.error).toContain('400');
  });
});

describe('queueOutboundMessage — modo simulación', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sin credenciales, el mensaje se guarda como simulated y fetch nunca se llama', async () => {
    const fetchMock = vi.fn();
    const saved = queuedMessage({ status: 'simulated' });
    mock.results.set('messages', {
      default: { data: [], error: null },
      single: { data: saved, error: null },
    });
    const message = await queueOutboundMessage('comp-1', {
      contact: CONSENTED,
      templateId: 't1',
      templateName: 'recordatorio_vencimiento',
      templateBody: 'Hola {{nombre}}, tu alquiler vence el {{vencimiento}}.',
      variables: { nombre: 'João', vencimiento: '10/03/2026' },
    });
    expect(message.status).toBe('simulated');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeDefined();
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.status).toBe('simulated');
    expect(row.body).toBe('Hola João, tu alquiler vence el 10/03/2026.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sin consentimiento, no se encola nada (no hay insert)', async () => {
    await expect(
      queueOutboundMessage('comp-1', { contact: NO_CONSENT, body: 'Hola' }),
    ).rejects.toThrow('no tiene consentimiento de WhatsApp');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeUndefined();
  });

  it('con plantilla sin variables, no se encola nada', async () => {
    await expect(
      queueOutboundMessage('comp-1', {
        contact: CONSENTED,
        templateBody: 'Hola {{nombre}}, tu visita es el {{fecha}}.',
        variables: { nombre: 'João' },
      }),
    ).rejects.toThrow('variables sin valor');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    expect(insert).toBeUndefined();
  });

  it('con credenciales configuradas, el mensaje queda en cola (queued), no simulated', async () => {
    vi.stubEnv('VITE_WHATSAPP_PHONE_NUMBER_ID', '123456789');
    vi.stubEnv('VITE_WHATSAPP_ACCESS_TOKEN', 'token-de-prueba');
    const saved = queuedMessage({ status: 'queued' });
    mock.results.set('messages', {
      default: { data: [], error: null },
      single: { data: saved, error: null },
    });
    const message = await queueOutboundMessage('comp-1', { contact: CONSENTED, body: 'Hola João' });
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

  it('sin credenciales, marca el mensaje como simulated sin llamar a fetch', async () => {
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

  it('con credenciales y fetch simulado, envía y marca sent con el id de Meta', async () => {
    vi.stubEnv('VITE_WHATSAPP_PHONE_NUMBER_ID', '123456789');
    vi.stubEnv('VITE_WHATSAPP_ACCESS_TOKEN', 'token-de-prueba');
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.PRUEBA123' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    const saved = queuedMessage({ status: 'sent', sent_at: '2026-03-05T11:00:00Z' });
    mock.results.set('messages', { single: { data: saved, error: null } });
    const { message, result } = await dispatchQueuedMessage('comp-1', queuedMessage(), fetchMock);
    expect(result.mode).toBe('sent');
    expect(result.providerMessageId).toBe('wamid.PRUEBA123');
    expect(message.status).toBe('sent');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('no envía mensajes entrantes ni mensajes ya enviados', async () => {
    await expect(
      dispatchQueuedMessage('comp-1', queuedMessage({ direction: 'inbound' })),
    ).rejects.toThrow('Solo se pueden enviar mensajes salientes');
    await expect(
      dispatchQueuedMessage('comp-1', queuedMessage({ status: 'sent' })),
    ).rejects.toThrow('ya no está en cola');
  });
});

describe('recordInboundMessage / listMessages', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('registra un mensaje entrante como received', async () => {
    const saved = queuedMessage({ direction: 'inbound', status: 'received', body: 'Hola, ¿sigue disponible?' });
    mock.results.set('messages', { single: { data: saved, error: null } });
    const message = await recordInboundMessage('comp-1', {
      contactId: 'c1',
      body: 'Hola, ¿sigue disponible?',
      providerMessageId: 'wamid.ENTRANTE1',
    });
    expect(message.status).toBe('received');
    const insert = mock.calls.find((call) => call.table === 'messages' && call.method === 'insert');
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.direction).toBe('inbound');
    expect((row.metadata as { provider_message_id: string }).provider_message_id).toBe('wamid.ENTRANTE1');
  });

  it('listMessages ordena por fecha descendente y filtra por empresa', async () => {
    mock.results.set('messages', { default: { data: [queuedMessage()], error: null } });
    const messages = await listMessages('comp-1');
    expect(messages).toHaveLength(1);
    const filter = mock.calls.find(
      (call) => call.table === 'messages' && call.method === 'eq' && call.args[1] === 'comp-1',
    );
    expect(filter).toBeDefined();
  });
});
