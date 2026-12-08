import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  activateContract,
  cancelContract,
  createContract,
  listContractVersions,
  terminateContract,
} from '../../../src/features/contratos/services/contracts';
import { generateContractDocument } from '../../../src/features/contratos/services/generate';
import type { Contract, ContractTemplate } from '../../../src/features/contratos/types';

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
  name: 'Plantilla de ejemplo — alquiler',
  category: 'rent',
  body: 'Inquilino: {{inquilino_nombre}}.\nInmueble: {{inmueble_direccion}}.\nValor: {{valor_alquiler}}.',
  fields_schema: [{ key: 'valor_alquiler', label: 'Valor del alquiler (R$)', type: 'money', required: true }],
  version: 1,
  status: 'active',
  language: 'es',
  created_by: 'user-1',
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

const DRAFT_CONTRACT: Contract = {
  id: 'contract-1',
  company_id: 'comp-1',
  template_id: 'template-1',
  template_version: 1,
  property_id: 'prop-1',
  owner_id: 'owner-1',
  client_id: 'client-1',
  broker_id: null,
  rental_contract_id: null,
  title: 'Contrato de alquiler — APT-9001 — María de Prueba',
  data: {
    inquilino_nombre: 'María de Prueba',
    inmueble_direccion: 'Rua Brasil 616, Centro, Campo Grande - MS',
    valor_alquiler: 1800,
  },
  status: 'draft',
  signed_at: null,
  pdf_storage_path: null,
  signed_pdf_storage_path: null,
  approved_by: null,
  approved_at: null,
  created_by: 'user-1',
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

beforeEach(() => {
  mock.calls.length = 0;
  mock.results.clear();
  mock.storageCalls.length = 0;
  mock.storageBehavior.uploadError = null;
  mock.from.mockClear();
  mock.storageFrom.mockClear();
});

function updateCallsOn(table: string) {
  return mock.calls.filter((c) => c.table === table && c.method === 'update');
}

describe('contratos: creación y estados', () => {
  it('crea un contrato en borrador', async () => {
    mock.results.set('contracts', { single: { data: DRAFT_CONTRACT, error: null } });
    const created = await createContract(
      'comp-1',
      {
        templateId: 'template-1',
        templateVersion: 1,
        propertyId: 'prop-1',
        ownerId: 'owner-1',
        clientId: 'client-1',
        title: 'Contrato de alquiler — APT-9001 — María de Prueba',
        data: DRAFT_CONTRACT.data,
      },
      'user-1',
    );
    expect(created.status).toBe('draft');
    const insert = mock.calls.find((c) => c.table === 'contracts' && c.method === 'insert');
    expect((insert?.args[0] as Record<string, unknown>).status).toBe('draft');
  });

  it('un borrador NUNCA se activa sin confirmación explícita', async () => {
    mock.results.set('contracts', { maybeSingle: { data: DRAFT_CONTRACT, error: null } });
    await expect(
      activateContract('comp-1', 'contract-1', 'user-1', { confirmed: false }),
    ).rejects.toThrow(/confirmación explícita/);
    // Sin confirmación no se escribe nada en la base.
    expect(updateCallsOn('contracts')).toHaveLength(0);
  });

  it('con confirmación, la activación registra quién aprobó y cuándo', async () => {
    const active = { ...DRAFT_CONTRACT, status: 'active' as const, approved_by: 'user-1', approved_at: '2026-12-08T11:00:00Z' };
    mock.results.set('contracts', {
      maybeSingle: { data: DRAFT_CONTRACT, error: null },
      single: { data: active, error: null },
    });
    const activated = await activateContract('comp-1', 'contract-1', 'user-1', { confirmed: true });
    expect(activated.status).toBe('active');
    const update = updateCallsOn('contracts')[0];
    const row = update.args[0] as Record<string, unknown>;
    expect(row.status).toBe('active');
    expect(row.approved_by).toBe('user-1');
    expect(typeof row.approved_at).toBe('string');
  });

  it('no se puede activar un contrato que ya está vigente', async () => {
    mock.results.set('contracts', {
      maybeSingle: { data: { ...DRAFT_CONTRACT, status: 'active' as const }, error: null },
    });
    await expect(
      activateContract('comp-1', 'contract-1', 'user-1', { confirmed: true }),
    ).rejects.toThrow(/No se puede activar/);
    expect(updateCallsOn('contracts')).toHaveLength(0);
  });

  it('no se puede rescindir un borrador ni cancelar un contrato vigente', async () => {
    mock.results.set('contracts', { maybeSingle: { data: DRAFT_CONTRACT, error: null } });
    await expect(terminateContract('comp-1', 'contract-1')).rejects.toThrow(/No se puede rescindir/);

    mock.results.set('contracts', {
      maybeSingle: { data: { ...DRAFT_CONTRACT, status: 'active' as const }, error: null },
    });
    await expect(cancelContract('comp-1', 'contract-1')).rejects.toThrow(/Solo se puede cancelar/);
  });
});

describe('contratos: generación de PDF y versiones', () => {
  it('genera el PDF, lo sube a Storage y crea la versión 1', async () => {
    const versionRow = {
      id: 'version-1',
      company_id: 'comp-1',
      contract_id: 'contract-1',
      version_number: 1,
      data: DRAFT_CONTRACT.data,
      pdf_storage_path: 'comp-1/contracts/contract-1/v1-contrato.pdf',
      signature_status: 'pending',
      created_by: 'user-1',
      created_at: '2026-12-08T10:05:00Z',
      updated_at: '2026-12-08T10:05:00Z',
    };
    mock.results.set('contract_versions', {
      default: { data: [], error: null },
      single: { data: versionRow, error: null },
    });
    mock.results.set('contracts', {
      single: { data: { ...DRAFT_CONTRACT, pdf_storage_path: versionRow.pdf_storage_path }, error: null },
    });

    const result = await generateContractDocument('comp-1', DRAFT_CONTRACT, DEMO_TEMPLATE, 'user-1');

    expect(result.version.version_number).toBe(1);
    expect(result.uploaded).toBe(true);
    // La ruta real incluye la marca de tiempo de la subida.
    expect(result.storagePath).toMatch(/^comp-1\/contracts\/contract-1\/v1-\d+-contrato\.pdf$/);
    expect(result.missingVariables).toEqual([]);
    expect(result.pdfBytes.length).toBeGreaterThan(500);
    expect(new TextDecoder().decode(result.pdfBytes.slice(0, 5))).toBe('%PDF-');

    // Subida al bucket contract-documents.
    expect(mock.storageCalls).toHaveLength(1);
    expect(mock.storageCalls[0].bucket).toBe('contract-documents');
    expect(mock.storageCalls[0].method).toBe('upload');

    // La versión guarda la instantánea de los datos.
    const versionInsert = mock.calls.find(
      (c) => c.table === 'contract_versions' && c.method === 'insert',
    );
    const versionData = (versionInsert?.args[0] as Record<string, unknown>).data as Record<string, unknown>;
    expect(versionData.inquilino_nombre).toBe('María de Prueba');
    expect(versionData.valor_alquiler).toBe(1800);
  });

  it('regenerar crea una versión nueva y conserva las anteriores', async () => {
    const versionRowV2 = {
      id: 'version-2',
      company_id: 'comp-1',
      contract_id: 'contract-1',
      version_number: 2,
      data: { ...DRAFT_CONTRACT.data, valor_alquiler: 2000 },
      pdf_storage_path: 'comp-1/contracts/contract-1/v2-contrato.pdf',
      signature_status: 'pending',
      created_by: 'user-1',
      created_at: '2026-12-08T11:00:00Z',
      updated_at: '2026-12-08T11:00:00Z',
    };
    mock.results.set('contract_versions', {
      default: { data: [{ version_number: 1 }], error: null },
      single: { data: versionRowV2, error: null },
    });
    mock.results.set('contracts', {
      single: { data: { ...DRAFT_CONTRACT, data: versionRowV2.data }, error: null },
    });

    const result = await generateContractDocument('comp-1', DRAFT_CONTRACT, DEMO_TEMPLATE, 'user-1', {
      ...DRAFT_CONTRACT.data,
      valor_alquiler: 2000,
    });

    expect(result.version.version_number).toBe(2);
    const versionInsert = mock.calls.find(
      (c) => c.table === 'contract_versions' && c.method === 'insert',
    );
    expect((versionInsert?.args[0] as Record<string, unknown>).version_number).toBe(2);

    // El historial conserva ambas versiones (la vieja no se borra ni se reescribe).
    mock.results.set('contract_versions', {
      default: {
        data: [
          { ...versionRowV2 },
          { ...versionRowV2, id: 'version-1', version_number: 1, data: DRAFT_CONTRACT.data },
        ],
        error: null,
      },
    });
    const versions = await listContractVersions('comp-1', 'contract-1');
    expect(versions).toHaveLength(2);
    expect(versions.map((v) => v.version_number).sort()).toEqual([1, 2]);
  });

  it('si Storage falla, la generación no falla: el PDF queda pendiente y se guarda la versión', async () => {
    mock.storageBehavior.uploadError = { message: 'Bucket no encontrado' };
    const versionRow = {
      id: 'version-1',
      company_id: 'comp-1',
      contract_id: 'contract-1',
      version_number: 1,
      data: DRAFT_CONTRACT.data,
      pdf_storage_path: 'pendiente/contrato.pdf',
      signature_status: 'pending',
      created_by: 'user-1',
      created_at: '2026-12-08T10:05:00Z',
      updated_at: '2026-12-08T10:05:00Z',
    };
    mock.results.set('contract_versions', {
      default: { data: [], error: null },
      single: { data: versionRow, error: null },
    });
    mock.results.set('contracts', {
      single: { data: { ...DRAFT_CONTRACT, pdf_storage_path: 'pendiente/contrato.pdf' }, error: null },
    });

    const result = await generateContractDocument('comp-1', DRAFT_CONTRACT, DEMO_TEMPLATE, 'user-1');

    expect(result.uploaded).toBe(false);
    expect(result.storagePath).toBe('pendiente/contrato.pdf');
    expect(result.pdfBytes.length).toBeGreaterThan(0);
    // La versión se registra igual: el PDF se regenera bajo demanda.
    expect(mock.calls.some((c) => c.table === 'contract_versions' && c.method === 'insert')).toBe(true);
  });

  it('informa las variables sin valor en lugar de inventarlas', async () => {
    const versionRow = {
      id: 'version-1',
      company_id: 'comp-1',
      contract_id: 'contract-1',
      version_number: 1,
      data: { inquilino_nombre: 'María de Prueba' },
      pdf_storage_path: 'pendiente/contrato.pdf',
      signature_status: 'pending',
      created_by: 'user-1',
      created_at: '2026-12-08T10:05:00Z',
      updated_at: '2026-12-08T10:05:00Z',
    };
    mock.results.set('contract_versions', {
      default: { data: [], error: null },
      single: { data: versionRow, error: null },
    });
    mock.results.set('contracts', {
      single: { data: { ...DRAFT_CONTRACT, data: versionRow.data }, error: null },
    });

    const result = await generateContractDocument('comp-1', DRAFT_CONTRACT, DEMO_TEMPLATE, 'user-1', {
      inquilino_nombre: 'María de Prueba',
    });
    expect(result.missingVariables).toEqual(['inmueble_direccion', 'valor_alquiler']);
  });

  it('no se regenera el documento de un contrato rescindido', async () => {
    const terminated = { ...DRAFT_CONTRACT, status: 'terminated' as const };
    await expect(
      generateContractDocument('comp-1', terminated, DEMO_TEMPLATE, 'user-1'),
    ).rejects.toThrow(/No se puede generar/);
    expect(mock.calls.filter((c) => c.table === 'contract_versions')).toHaveLength(0);
  });
});
