import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  contarNaoLidas,
  filtrarNotificacoes,
  montarMatrizPreferencias,
  resolverPreferencia,
} from './logic';
import type { AppNotification, NotificationPreference } from './types';

function pref(
  channel: NotificationPreference['channel'],
  category: string,
  is_enabled: boolean,
): NotificationPreference {
  return {
    id: `${channel}-${category}`,
    company_id: 'empresa-1',
    user_id: 'usuario-1',
    channel,
    category,
    is_enabled,
    created_at: '2026-12-14T00:00:00Z',
    updated_at: '2026-12-14T00:00:00Z',
  };
}

function notificacao(id: string, status: AppNotification['status']): AppNotification {
  return {
    id,
    company_id: 'empresa-1',
    user_id: 'usuario-1',
    type: 'task',
    title: `Notificação ${id}`,
    message: null,
    payload: {},
    related_entity_type: null,
    related_entity_id: null,
    status,
    read_at: status === 'unread' ? null : '2026-12-14T00:00:00Z',
    created_at: '2026-12-14T00:00:00Z',
    updated_at: '2026-12-14T00:00:00Z',
  };
}

describe('canais e categorias', () => {
  it('só o canal interno está ativo; e-mail e WhatsApp exigem integração', () => {
    const ativos = NOTIFICATION_CHANNELS.filter((canal) => canal.ativo);
    expect(ativos.map((canal) => canal.value)).toEqual(['interno']);
    for (const canal of NOTIFICATION_CHANNELS.filter((c) => !c.ativo)) {
      expect(canal.descricao).toMatch(/integração e credenciais/);
    }
  });

  it('categorias são os valores de notification_type da migração 015', () => {
    expect(NOTIFICATION_CATEGORIES.map((c) => c.value)).toEqual([
      'task',
      'payment',
      'contract',
      'visit',
      'case',
      'system',
      'other',
    ]);
  });
});

describe('resolverPreferencia', () => {
  it('sem linha gravada, o padrão é ativado (opt-out)', () => {
    expect(resolverPreferencia([], 'interno', 'task')).toBe(true);
    expect(resolverPreferencia([], 'email', 'payment')).toBe(true);
  });

  it('respeita a linha gravada do usuário', () => {
    const prefs = [pref('interno', 'task', false), pref('whatsapp', 'visit', true)];
    expect(resolverPreferencia(prefs, 'interno', 'task')).toBe(false);
    expect(resolverPreferencia(prefs, 'whatsapp', 'visit')).toBe(true);
    // Outra categoria do mesmo canal continua no padrão.
    expect(resolverPreferencia(prefs, 'interno', 'visit')).toBe(true);
  });
});

describe('montarMatrizPreferencias', () => {
  it('gera categoria × canal com o estado efetivo e o canal ativo marcado', () => {
    const matriz = montarMatrizPreferencias([pref('email', 'contract', false)]);
    expect(matriz).toHaveLength(NOTIFICATION_CATEGORIES.length * NOTIFICATION_CHANNELS.length);

    const desligada = matriz.find((c) => c.channel === 'email' && c.category === 'contract');
    expect(desligada?.isEnabled).toBe(false);
    expect(desligada?.canalAtivo).toBe(false);

    const interna = matriz.find((c) => c.channel === 'interno' && c.category === 'contract');
    expect(interna?.isEnabled).toBe(true);
    expect(interna?.canalAtivo).toBe(true);
  });
});

describe('filtros da lista', () => {
  const lista = [
    notificacao('1', 'unread'),
    notificacao('2', 'read'),
    notificacao('3', 'unread'),
    notificacao('4', 'archived'),
  ];

  it('filtra não lidas e lidas; arquivadas só em "todas"', () => {
    expect(filtrarNotificacoes(lista, 'nao_lidas').map((n) => n.id)).toEqual(['1', '3']);
    expect(filtrarNotificacoes(lista, 'lidas').map((n) => n.id)).toEqual(['2']);
    expect(filtrarNotificacoes(lista, 'todas')).toHaveLength(4);
  });

  it('conta as não lidas', () => {
    expect(contarNaoLidas(lista)).toBe(2);
    expect(contarNaoLidas([])).toBe(0);
  });
});
