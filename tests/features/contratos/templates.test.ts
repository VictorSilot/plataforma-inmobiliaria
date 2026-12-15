import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  archiveTemplate,
  createTemplate,
  listTemplates,
  updateTemplate,
} from '../../../src/features/contratos/services/templates';
import type { ContractTemplate } from '../../../src/features/contratos/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_TEMPLATE: ContractTemplate = {
  id: 'template-1',
  company_id: 'comp-1',
  name: 'Contrato de locação',
  category: 'rent',
  body: 'Locatário: {{inquilino_nombre}}. Valor: {{valor_alquiler}}.',
  fields_schema: [{ key: 'valor_alquiler', label: 'Valor do aluguel (R$)', type: 'money', required: true }],
  version: 1,
  status: 'active',
  language: 'es',
  source: null,
  catalog_id: null,
  review_status: null,
  created_by: 'user-1',
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
  mock.storageCalls.length = 0;
  mock.from.mockClear();
  mock.storageFrom.mockClear();
});

describe('templates', () => {
  it('lista os modelos da empresa', async () => {
    mock.results.set('contract_templates', {
      default: { data: [DEMO_TEMPLATE], error: null },
    });
    const templates = await listTemplates('comp-1');
    expect(templates).toHaveLength(1);
    expect(templates[0].name).toBe('Contrato de locação');
    expect(mock.calls.some((c) => c.table === 'contract_templates' && c.method === 'eq' && c.args[0] === 'company_id')).toBe(true);
  });

  it('cria um modelo novo como versão 1 ativa', async () => {
    mock.results.set('contract_templates', {
      single: { data: { ...DEMO_TEMPLATE, id: 'template-2' }, error: null },
    });
    const created = await createTemplate(
      'comp-1',
      {
        name: 'Contrato de venda',
        category: 'sale',
        body: 'Comprador: {{cliente_nombre}}.',
        fieldsSchema: [],
        language: 'pt',
      },
      'user-1',
    );
    expect(created.id).toBe('template-2');
    const insert = mock.calls.find((c) => c.table === 'contract_templates' && c.method === 'insert');
    expect(insert).toBeDefined();
    const row = insert?.args[0] as Record<string, unknown>;
    expect(row.version).toBe(1);
    expect(row.status).toBe('active');
    expect(row.language).toBe('pt');
    expect(row.company_id).toBe('comp-1');
    expect(row.created_by).toBe('user-1');
  });

  it('editar um modelo cria uma nova versão e arquiva a anterior', async () => {
    const newVersion = { ...DEMO_TEMPLATE, id: 'template-1-v2', version: 2 };
    mock.results.set('contract_templates', {
      maybeSingle: { data: DEMO_TEMPLATE, error: null },
      single: { data: newVersion, error: null },
      default: { data: null, error: null },
    });
    const updated = await updateTemplate(
      'comp-1',
      'template-1',
      {
        name: 'Contrato de locação',
        category: 'rent',
        body: 'Locatário: {{inquilino_nombre}}. Valor: {{valor_alquiler}}. Prazo: {{plazo_meses}} meses.',
        fieldsSchema: DEMO_TEMPLATE.fields_schema,
        language: 'es',
      },
      'user-1',
    );
    expect(updated.version).toBe(2);
    expect(updated.id).toBe('template-1-v2');

    const insert = mock.calls.find((c) => c.table === 'contract_templates' && c.method === 'insert');
    const insertedRow = insert?.args[0] as Record<string, unknown>;
    expect(insertedRow.version).toBe(2);
    expect(insertedRow.status).toBe('active');

    const archive = mock.calls.find(
      (c) =>
        c.table === 'contract_templates' &&
        c.method === 'update' &&
        (c.args[0] as Record<string, unknown>).status === 'archived',
    );
    expect(archive).toBeDefined();
    // A versão anterior fica arquivada: os contratos já gerados não mudam.
    expect(mock.calls.filter((c) => c.method === 'update' && c.table === 'contract_templates')).toHaveLength(1);
  });

  it('arquiva um modelo', async () => {
    await archiveTemplate('comp-1', 'template-1');
    const update = mock.calls.find((c) => c.table === 'contract_templates' && c.method === 'update');
    expect(update).toBeDefined();
    expect((update?.args[0] as Record<string, unknown>).status).toBe('archived');
  });
});
