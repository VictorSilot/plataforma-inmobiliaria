import { describe, expect, it } from 'vitest';
import { parseInboundWebhook, verifyWebhookHandshake } from '../../../src/features/whatsapp/services/webhook';

/**
 * Testes do stub de webhook de entrada (Etapa 14): verificação do
 * handshake da Meta e parsing do payload. O webhook real não está
 * implantado; estas funções puras são o contrato que a Edge
 * Function da Etapa 15 deverá cumprir.
 */

describe('verifyWebhookHandshake', () => {
  it('retorna o challenge com modo subscribe e token correto', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'subscribe', 'hub.verify_token': 'token-de-teste', 'hub.challenge': 'DESAFIO123' },
        'token-de-teste',
      ),
    ).toBe('DESAFIO123');
  });

  it('rejeita um token incorreto', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'subscribe', 'hub.verify_token': 'token-errado', 'hub.challenge': 'DESAFIO123' },
        'token-de-teste',
      ),
    ).toBeNull();
  });

  it('rejeita modos diferentes de subscribe e handshakes incompletos', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'unsubscribe', 'hub.verify_token': 'token-de-teste', 'hub.challenge': 'X' },
        'token-de-teste',
      ),
    ).toBeNull();
    expect(
      verifyWebhookHandshake({ 'hub.mode': 'subscribe', 'hub.verify_token': 'token-de-teste' }, 'token-de-teste'),
    ).toBeNull();
  });
});

describe('parseInboundWebhook', () => {
  it('extrai uma mensagem de texto de entrada', () => {
    const events = parseInboundWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '5567999996666',
                    id: 'wamid.ENTRADA1',
                    timestamp: '1772700000',
                    type: 'text',
                    text: { body: 'Olá, o apartamento ainda está disponível?' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(events).toHaveLength(1);
    expect(events[0].from).toBe('5567999996666');
    expect(events[0].text).toBe('Olá, o apartamento ainda está disponível?');
    expect(events[0].providerMessageId).toBe('wamid.ENTRADA1');
    expect(events[0].timestamp).toBe(new Date(1772700000 * 1000).toISOString());
  });

  it('ignora eventos que não são mensagens de texto (estados, imagens)', () => {
    const events = parseInboundWebhook({
      entry: [
        {
          changes: [
            { value: { statuses: [{ id: 'wamid.X', status: 'delivered' }] } },
            { value: { messages: [{ from: '5567999996666', id: 'wamid.Y', timestamp: '1', type: 'image' }] } },
          ],
        },
      ],
    });
    expect(events).toEqual([]);
  });

  it('nunca lança com payloads malformados', () => {
    expect(parseInboundWebhook(null)).toEqual([]);
    expect(parseInboundWebhook('nao-e-um-objeto')).toEqual([]);
    expect(parseInboundWebhook({})).toEqual([]);
    expect(parseInboundWebhook({ entry: 'quebrado' })).toEqual([]);
    expect(parseInboundWebhook({ entry: [{ changes: [{ value: null }] }] })).toEqual([]);
  });
});
