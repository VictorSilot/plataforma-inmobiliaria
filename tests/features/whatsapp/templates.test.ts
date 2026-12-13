import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  TEMPLATE_PREVIEW_VALUES,
  createTemplate,
  extractVariables,
  getTemplate,
  listTemplates,
  renderTemplate,
  setTemplateActive,
} from '../../../src/features/whatsapp/services/templates';

/**
 * Testes de modelos de mensagens (Etapa 14): substituição de
 * variáveis, criação e ativação.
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

describe('extractVariables / renderTemplate', () => {
  it('extrai as variáveis {{...}} sem duplicados', () => {
    expect(extractVariables('Olá {{nombre}}, seu aluguel de {{valor}} vence em {{vencimiento}}. {{nombre}}')).toEqual([
      'nombre',
      'valor',
      'vencimiento',
    ]);
  });

  it('substitui as variáveis por valores reais', () => {
    const result = renderTemplate('Olá {{nombre}}, seu aluguel de {{valor}} vence em {{vencimiento}}.', {
      nombre: 'João',
      valor: 'R$ 2.000,00',
      vencimiento: '10/03/2026',
    });
    expect(result.text).toBe('Olá João, seu aluguel de R$ 2.000,00 vence em 10/03/2026.');
    expect(result.missing).toEqual([]);
  });

  it('não inventa valores: as variáveis sem valor ficam como {{...}} e são reportadas', () => {
    const result = renderTemplate('Olá {{nombre}}, sua visita é em {{fecha}} às {{hora}}.', {
      nombre: 'Maria',
    });
    expect(result.text).toContain('{{fecha}}');
    expect(result.text).toContain('{{hora}}');
    expect(result.missing).toEqual(['fecha', 'hora']);
  });

  it('a prévia usa somente valores de exemplo, nunca dados reais', () => {
    const result = renderTemplate('Olá {{nombre}}, visita a {{inmueble}} em {{fecha}}.', TEMPLATE_PREVIEW_VALUES);
    expect(result.text).toContain('Cliente de Teste');
    expect(result.missing).toEqual([]);
  });
});

describe('serviço de modelos (Supabase simulado)', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('listTemplates filtra por empresa', async () => {
    mock.results.set('message_templates', {
      default: { data: [{ id: 't1', name: 'lembrete_vencimento' }], error: null },
    });
    const templates = await listTemplates('comp-1');
    expect(templates).toHaveLength(1);
    const filter = mock.calls.find(
      (call) => call.table === 'message_templates' && call.method === 'eq' && call.args[1] === 'comp-1',
    );
    expect(filter).toBeDefined();
  });

  it('createTemplate insere o modelo com seu canal e corpo', async () => {
    const created = { id: 't1', company_id: 'comp-1', name: 'lembrete_vencimento', channel: 'whatsapp', body: 'Olá {{nombre}}' };
    mock.results.set('message_templates', { single: { data: created, error: null } });
    const template = await createTemplate('comp-1', {
      name: 'lembrete_vencimento',
      channel: 'whatsapp',
      body: 'Olá {{nombre}}',
    });
    expect(template.id).toBe('t1');
    const insert = mock.calls.find((call) => call.table === 'message_templates' && call.method === 'insert');
    expect(insert).toBeDefined();
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.company_id).toBe('comp-1');
    expect(row.body).toBe('Olá {{nombre}}');
  });

  it('createTemplate rejeita um corpo vazio', async () => {
    await expect(
      createTemplate('comp-1', { name: 'vazio', channel: 'whatsapp', body: '   ' }),
    ).rejects.toThrow('obrigatório');
  });

  it('setTemplateActive desativa um modelo', async () => {
    mock.results.set('message_templates', { default: { data: null, error: null } });
    await setTemplateActive('comp-1', 't1', false);
    const update = mock.calls.find((call) => call.table === 'message_templates' && call.method === 'update');
    expect(update).toBeDefined();
    expect((update?.args as unknown[])[0]).toEqual({ is_active: false });
  });

  it('getTemplate retorna null quando não existe', async () => {
    mock.results.set('message_templates', { maybeSingle: { data: null, error: null } });
    expect(await getTemplate('comp-1', 'inexistente')).toBeNull();
  });
});
