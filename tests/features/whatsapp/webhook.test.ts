import { describe, expect, it } from 'vitest';
import { parseInboundWebhook, verifyWebhookHandshake } from '../../../src/features/whatsapp/services/webhook';

/**
 * Pruebas del stub de webhook entrante (Etapa 14): verificación del
 * handshake de Meta y parseo del payload. El webhook real no está
 * desplegado; estas funciones puras son el contrato que la Edge
 * Function de la Etapa 15 deberá cumplir.
 */

describe('verifyWebhookHandshake', () => {
  it('devuelve el challenge con modo subscribe y token correcto', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'subscribe', 'hub.verify_token': 'token-de-prueba', 'hub.challenge': 'DESAFIO123' },
        'token-de-prueba',
      ),
    ).toBe('DESAFIO123');
  });

  it('rechaza un token incorrecto', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'subscribe', 'hub.verify_token': 'token-malo', 'hub.challenge': 'DESAFIO123' },
        'token-de-prueba',
      ),
    ).toBeNull();
  });

  it('rechaza modos distintos de subscribe y handshakes incompletos', () => {
    expect(
      verifyWebhookHandshake(
        { 'hub.mode': 'unsubscribe', 'hub.verify_token': 'token-de-prueba', 'hub.challenge': 'X' },
        'token-de-prueba',
      ),
    ).toBeNull();
    expect(
      verifyWebhookHandshake({ 'hub.mode': 'subscribe', 'hub.verify_token': 'token-de-prueba' }, 'token-de-prueba'),
    ).toBeNull();
  });
});

describe('parseInboundWebhook', () => {
  it('extrae un mensaje de texto entrante', () => {
    const events = parseInboundWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '5567999996666',
                    id: 'wamid.ENTRANTE1',
                    timestamp: '1772700000',
                    type: 'text',
                    text: { body: 'Hola, ¿sigue disponible el apartamento?' },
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
    expect(events[0].text).toBe('Hola, ¿sigue disponible el apartamento?');
    expect(events[0].providerMessageId).toBe('wamid.ENTRANTE1');
    expect(events[0].timestamp).toBe(new Date(1772700000 * 1000).toISOString());
  });

  it('ignora eventos que no son mensajes de texto (estados, imágenes)', () => {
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

  it('nunca lanza con payloads malformados', () => {
    expect(parseInboundWebhook(null)).toEqual([]);
    expect(parseInboundWebhook('no-es-un-objeto')).toEqual([]);
    expect(parseInboundWebhook({})).toEqual([]);
    expect(parseInboundWebhook({ entry: 'roto' })).toEqual([]);
    expect(parseInboundWebhook({ entry: [{ changes: [{ value: null }] }] })).toEqual([]);
  });
});
