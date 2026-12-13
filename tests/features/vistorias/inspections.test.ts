import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  confirmInspection,
  createInspection,
  findCounterpartInspection,
  getInspectionWithItems,
  saveInspectionItems,
  setInspectionStatus,
} from '../../../src/features/vistorias/services/inspections';
import type { Inspection } from '../../../src/features/vistorias/types';
import type { InspectionFormValues } from '../../../src/features/vistorias/validation';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_INSPECTION: Inspection = {
  id: 'insp-1',
  company_id: 'comp-1',
  property_id: 'prop-1',
  rental_contract_id: 'rent-1',
  type: 'entry',
  inspector_id: 'user-1',
  inspection_date: '2025-12-01T10:00:00Z',
  status: 'done',
  general_notes: null,
  pdf_storage_path: null,
  confirmed_by_owner_name: null,
  confirmed_by_owner_at: null,
  confirmed_by_tenant_name: null,
  confirmed_by_tenant_at: null,
  confirmed_by_inspector_name: null,
  confirmed_by_inspector_at: null,
  created_at: '2025-12-01T10:00:00Z',
  updated_at: '2025-12-01T10:00:00Z',
};

const FORM_VALUES: InspectionFormValues = {
  property_id: 'prop-1',
  rental_contract_id: 'rent-1',
  type: 'entry',
  inspector_id: 'user-1',
  inspection_date: '2025-12-01T10:00',
  status: 'scheduled',
  general_notes: '',
  items: [
    {
      room: 'Cozinha',
      element: 'Torneira',
      condition: 'good',
      description: 'Funciona sem vazamento.',
      comparison_note: null,
      photo_storage_paths: [],
    },
    {
      room: 'Banheiro',
      element: 'Paredes',
      condition: 'regular',
      description: 'Mancha preexistente junto ao chuveiro.',
      comparison_note: null,
      photo_storage_paths: [],
    },
  ],
};

describe('serviço de vistorias', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.storageCalls.length = 0;
    mock.results.clear();
    mock.storageBehavior.uploadError = null;
  });

  it('cria uma vistoria de entrada vinculada à locação', async () => {
    mock.results.set('inspections', {
      single: { data: DEMO_INSPECTION, error: null },
    });
    const created = await createInspection('comp-1', FORM_VALUES);
    expect(created.id).toBe('insp-1');
    expect(created.rental_contract_id).toBe('rent-1');
    const insertCall = mock.calls.find((c) => c.table === 'inspections' && c.method === 'insert');
    expect(insertCall).toBeDefined();
    const payload = (insertCall as { args: Array<Record<string, unknown>> }).args[0];
    expect(payload.company_id).toBe('comp-1');
    expect(payload.property_id).toBe('prop-1');
    expect(payload.type).toBe('entry');
  });

  it('salva o checklist: insere os itens com seu ambiente, elemento e estado', async () => {
    const savedItem = {
      id: 'item-1',
      company_id: 'comp-1',
      inspection_id: 'insp-1',
      room: 'Cozinha',
      element: 'Torneira',
      condition: 'good',
      description: 'Funciona sem vazamento.',
      photo_storage_paths: [],
      comparison_note: null,
      created_at: '2025-12-01T10:00:00Z',
      updated_at: '2025-12-01T10:00:00Z',
    };
    mock.results.set('inspection_items', {
      single: { data: savedItem, error: null },
      default: { data: [savedItem], error: null },
    });
    const saved = await saveInspectionItems('comp-1', 'insp-1', FORM_VALUES.items, new Map());
    expect(saved.length).toBe(2);
    const inserts = mock.calls.filter((c) => c.table === 'inspection_items' && c.method === 'insert');
    expect(inserts.length).toBe(2);
    const firstPayload = (inserts[0] as { args: Array<Record<string, unknown>> }).args[0];
    expect(firstPayload.room).toBe('Cozinha');
    expect(firstPayload.element).toBe('Torneira');
    expect(firstPayload.condition).toBe('good');
    expect(firstPayload.inspection_id).toBe('insp-1');
  });

  it('envia as fotos pendentes ao salvar e adiciona seus caminhos ao item', async () => {
    const savedItem = {
      id: 'item-1',
      company_id: 'comp-1',
      inspection_id: 'insp-1',
      room: 'Cozinha',
      element: 'Torneira',
      condition: 'good',
      description: null,
      photo_storage_paths: [],
      comparison_note: null,
      created_at: '2025-12-01T10:00:00Z',
      updated_at: '2025-12-01T10:00:00Z',
    };
    mock.results.set('inspection_items', {
      single: { data: savedItem, error: null },
      default: { data: [savedItem], error: null },
    });
    const file = new File(['foto'], 'grifo.jpg', { type: 'image/jpeg' });
    await saveInspectionItems('comp-1', 'insp-1', FORM_VALUES.items, new Map([[0, [file]]]));
    const uploadCall = mock.storageCalls.find(
      (c) => c.bucket === 'inspection-photos' && c.method === 'upload',
    );
    expect(uploadCall).toBeDefined();
    const inserts = mock.calls.filter((c) => c.table === 'inspection_items' && c.method === 'insert');
    const firstPayload = (inserts[0] as { args: Array<Record<string, unknown>> }).args[0];
    const paths = firstPayload.photo_storage_paths as string[];
    expect(paths.length).toBe(1);
    expect(paths[0]).toContain('comp-1/inspections/insp-1/');
  });

  it('se Storage falha, salva a foto como pendente sem quebrar o salvamento', async () => {
    mock.storageBehavior.uploadError = { message: 'bucket inspection-photos não existe' };
    const savedItem = {
      id: 'item-1',
      company_id: 'comp-1',
      inspection_id: 'insp-1',
      room: 'Cozinha',
      element: 'Torneira',
      condition: 'good',
      description: null,
      photo_storage_paths: [],
      comparison_note: null,
      created_at: '2025-12-01T10:00:00Z',
      updated_at: '2025-12-01T10:00:00Z',
    };
    mock.results.set('inspection_items', {
      single: { data: savedItem, error: null },
      default: { data: [savedItem], error: null },
    });
    const file = new File(['foto'], 'grifo.jpg', { type: 'image/jpeg' });
    const saved = await saveInspectionItems('comp-1', 'insp-1', FORM_VALUES.items, new Map([[0, [file]]]));
    expect(saved.length).toBe(2);
    const inserts = mock.calls.filter((c) => c.table === 'inspection_items' && c.method === 'insert');
    const firstPayload = (inserts[0] as { args: Array<Record<string, unknown>> }).args[0];
    expect(firstPayload.photo_storage_paths).toEqual(['pendiente/grifo.jpg']);
  });

  it('carrega uma vistoria com seus itens', async () => {
    mock.results.set('inspections', {
      maybeSingle: { data: DEMO_INSPECTION, error: null },
    });
    mock.results.set('inspection_items', {
      default: {
        data: [
          {
            id: 'item-1',
            company_id: 'comp-1',
            inspection_id: 'insp-1',
            room: 'Cozinha',
            element: 'Torneira',
            condition: 'good',
            description: null,
            photo_storage_paths: [],
            comparison_note: null,
            created_at: '2025-12-01T10:00:00Z',
            updated_at: '2025-12-01T10:00:00Z',
          },
        ],
        error: null,
      },
    });
    const loaded = await getInspectionWithItems('comp-1', 'insp-1');
    expect(loaded?.id).toBe('insp-1');
    expect(loaded?.items.length).toBe(1);
    expect(loaded?.items[0].element).toBe('Torneira');
  });

  it('encontra a vistoria de saída da mesma locação', async () => {
    const exitInspection: Inspection = {
      ...DEMO_INSPECTION,
      id: 'insp-2',
      type: 'exit',
      inspection_date: '2026-11-28T10:00:00Z',
    };
    mock.results.set('inspections', {
      maybeSingle: { data: exitInspection, error: null },
    });
    const counterpart = await findCounterpartInspection('comp-1', DEMO_INSPECTION);
    expect(counterpart?.id).toBe('insp-2');
    expect(counterpart?.type).toBe('exit');
    const eqCalls = mock.calls.filter((c) => c.table === 'inspections' && c.method === 'eq');
    expect(eqCalls.some((c) => (c.args as unknown[])[0] === 'rental_contract_id')).toBe(true);
    expect(eqCalls.some((c) => (c.args as unknown[])[1] === 'exit')).toBe(true);
  });

  it('sem locação não há contraparte para comparar', async () => {
    const periodic: Inspection = { ...DEMO_INSPECTION, rental_contract_id: null, type: 'periodic' };
    const counterpart = await findCounterpartInspection('comp-1', periodic);
    expect(counterpart).toBeNull();
  });

  it('registra a confirmação do locatário com nome e data', async () => {
    const confirmed: Inspection = {
      ...DEMO_INSPECTION,
      confirmed_by_tenant_name: 'João Locatário de Teste',
      confirmed_by_tenant_at: '2025-12-01T11:05:00Z',
    };
    mock.results.set('inspections', {
      single: { data: confirmed, error: null },
    });
    const updated = await confirmInspection('comp-1', 'insp-1', 'tenant', 'João Locatário de Teste');
    expect(updated.confirmed_by_tenant_name).toBe('João Locatário de Teste');
    expect(updated.confirmed_by_tenant_at).toBeTruthy();
    const updateCall = mock.calls.find((c) => c.table === 'inspections' && c.method === 'update');
    expect(updateCall).toBeDefined();
    const payload = (updateCall as { args: Array<Record<string, unknown>> }).args[0];
    expect(payload.confirmed_by_tenant_name).toBe('João Locatário de Teste');
    expect(payload.confirmed_by_tenant_at).toBeTruthy();
  });

  it('altera o estado de programada para em andamento', async () => {
    mock.results.set('inspections', { default: { data: null, error: null } });
    await setInspectionStatus('comp-1', 'insp-1', 'in_progress');
    const updateCall = mock.calls.find((c) => c.table === 'inspections' && c.method === 'update');
    expect(updateCall).toBeDefined();
    const payload = (updateCall as { args: Array<Record<string, unknown>> }).args[0];
    expect(payload.status).toBe('in_progress');
  });
});
