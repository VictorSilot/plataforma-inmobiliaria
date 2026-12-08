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
 * Pruebas de plantillas de mensajes (Etapa 14): sustitución de
 * variables, creación y activación.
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
  it('extrae las variables {{...}} sin duplicados', () => {
    expect(extractVariables('Hola {{nombre}}, tu alquiler de {{valor}} vence el {{vencimiento}}. {{nombre}}')).toEqual([
      'nombre',
      'valor',
      'vencimiento',
    ]);
  });

  it('sustituye las variables con valores reales', () => {
    const result = renderTemplate('Hola {{nombre}}, tu alquiler de {{valor}} vence el {{vencimiento}}.', {
      nombre: 'João',
      valor: 'R$ 2.000,00',
      vencimiento: '10/03/2026',
    });
    expect(result.text).toBe('Hola João, tu alquiler de R$ 2.000,00 vence el 10/03/2026.');
    expect(result.missing).toEqual([]);
  });

  it('no inventa valores: las variables sin valor quedan como {{...}} y se reportan', () => {
    const result = renderTemplate('Hola {{nombre}}, tu visita es el {{fecha}} a las {{hora}}.', {
      nombre: 'María',
    });
    expect(result.text).toContain('{{fecha}}');
    expect(result.text).toContain('{{hora}}');
    expect(result.missing).toEqual(['fecha', 'hora']);
  });

  it('la vista previa usa solo valores de ejemplo, nunca datos reales', () => {
    const result = renderTemplate('Hola {{nombre}}, visita a {{inmueble}} el {{fecha}}.', TEMPLATE_PREVIEW_VALUES);
    expect(result.text).toContain('Cliente de Prueba');
    expect(result.missing).toEqual([]);
  });
});

describe('servicio de plantillas (Supabase simulado)', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('listTemplates filtra por empresa', async () => {
    mock.results.set('message_templates', {
      default: { data: [{ id: 't1', name: 'recordatorio_vencimiento' }], error: null },
    });
    const templates = await listTemplates('comp-1');
    expect(templates).toHaveLength(1);
    const filter = mock.calls.find(
      (call) => call.table === 'message_templates' && call.method === 'eq' && call.args[1] === 'comp-1',
    );
    expect(filter).toBeDefined();
  });

  it('createTemplate inserta la plantilla con su canal y cuerpo', async () => {
    const created = { id: 't1', company_id: 'comp-1', name: 'recordatorio_vencimiento', channel: 'whatsapp', body: 'Hola {{nombre}}' };
    mock.results.set('message_templates', { single: { data: created, error: null } });
    const template = await createTemplate('comp-1', {
      name: 'recordatorio_vencimiento',
      channel: 'whatsapp',
      body: 'Hola {{nombre}}',
    });
    expect(template.id).toBe('t1');
    const insert = mock.calls.find((call) => call.table === 'message_templates' && call.method === 'insert');
    expect(insert).toBeDefined();
    const row = (insert?.args as unknown[])[0] as Record<string, unknown>;
    expect(row.company_id).toBe('comp-1');
    expect(row.body).toBe('Hola {{nombre}}');
  });

  it('createTemplate rechaza un cuerpo vacío', async () => {
    await expect(
      createTemplate('comp-1', { name: 'vacia', channel: 'whatsapp', body: '   ' }),
    ).rejects.toThrow('obligatorio');
  });

  it('setTemplateActive desactiva una plantilla', async () => {
    mock.results.set('message_templates', { default: { data: null, error: null } });
    await setTemplateActive('comp-1', 't1', false);
    const update = mock.calls.find((call) => call.table === 'message_templates' && call.method === 'update');
    expect(update).toBeDefined();
    expect((update?.args as unknown[])[0]).toEqual({ is_active: false });
  });

  it('getTemplate devuelve null cuando no existe', async () => {
    mock.results.set('message_templates', { maybeSingle: { data: null, error: null } });
    expect(await getTemplate('comp-1', 'inexistente')).toBeNull();
  });
});
