import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTask, deleteTask, updateTaskStatus } from '../../../src/features/clientes/services/tasks';
import {
  deleteContactDocument,
  getDocumentDownloadUrl,
  listContactDocuments,
  uploadContactDocument,
} from '../../../src/features/clientes/services/documents';

const mockFrom = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageCreateSignedUrl = vi.fn();
const mockStorageRemove = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => mockStorageUpload(...args),
        createSignedUrl: (...args: unknown[]) => mockStorageCreateSignedUrl(...args),
        remove: (...args: unknown[]) => mockStorageRemove(...args),
      }),
    },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
const results = new Map<string, { data: unknown; error: unknown }>();
const singleResults = new Map<string, { data: unknown; error: unknown }>();

function makeBuilder(table: string): Chainable {
  const record = (method: string, args: unknown[]) => {
    calls.push({ table, method, args });
  };
  const builder = {} as Chainable;
  for (const method of ['insert', 'select', 'update', 'delete', 'eq', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      record(method, args);
      return builder;
    };
  }
  builder.single = async (...args: unknown[]) => {
    record('single', args);
    return singleResults.get(table) ?? { data: null, error: null };
  };
  builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
    const result = results.get(table) ?? { data: null, error: null };
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  };
  return builder;
}

describe('contact_tasks (tareas de seguimiento)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    singleResults.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    mockStorageUpload.mockReset();
    mockStorageCreateSignedUrl.mockReset();
    mockStorageRemove.mockReset();
    results.set('contact_tasks', { data: null, error: null });
    singleResults.set('contact_tasks', {
      data: { id: 'task-1', title: 'Llamar', status: 'pending' },
      error: null,
    });
  });

  it('crea la tarea con prioridad media y estado pendiente por defecto', async () => {
    const task = await createTask('comp-1', 'contact-1', 'user-1', {
      title: 'Llamar para agendar la visita',
      dueAt: '2026-12-20T10:00:00.000Z',
    });
    expect(task.id).toBe('task-1');

    const insert = calls.find((c) => c.table === 'contact_tasks' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      created_by: 'user-1',
      title: 'Llamar para agendar la visita',
      due_at: '2026-12-20T10:00:00.000Z',
      priority: 'medium',
      status: 'pending',
    });
  });

  it('completar una tarea registra completed_at', async () => {
    await updateTaskStatus('comp-1', 'task-1', 'done');
    const update = calls.find((c) => c.table === 'contact_tasks' && c.method === 'update');
    expect(update?.args[0]).toMatchObject({ status: 'done' });
    expect(
      typeof (update?.args[0] as Record<string, unknown>).completed_at,
    ).toBe('string');
  });

  it('reabrir una tarea limpia completed_at', async () => {
    await updateTaskStatus('comp-1', 'task-1', 'pending');
    const update = calls.find((c) => c.table === 'contact_tasks' && c.method === 'update');
    expect(update?.args[0]).toEqual({ status: 'pending', completed_at: null });
  });

  it('elimina la tarea solo dentro de su empresa', async () => {
    await deleteTask('comp-1', 'task-1');
    const del = calls.find((c) => c.table === 'contact_tasks' && c.method === 'delete');
    expect(del).toBeDefined();
    const eqCompany = calls.find(
      (c) => c.table === 'contact_tasks' && c.method === 'eq' && c.args[0] === 'company_id',
    );
    expect(eqCompany?.args[1]).toBe('comp-1');
  });
});

describe('contact_documents (documentos adjuntos)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    singleResults.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    mockStorageUpload.mockReset();
    mockStorageCreateSignedUrl.mockReset();
    mockStorageRemove.mockReset();
    results.set('contact_documents', { data: [], error: null });
    singleResults.set('contact_documents', {
      data: { id: 'doc-1', file_name: 'rg.pdf' },
      error: null,
    });
    mockStorageUpload.mockResolvedValue({ data: { path: 'x' }, error: null });
    mockStorageRemove.mockResolvedValue({ data: null, error: null });
  });

  function testFile(): File {
    return new File(['contenido de prueba'], 'rg.pdf', { type: 'application/pdf' });
  }

  it('sube el archivo a Storage y registra sus metadatos con la ruta de la empresa', async () => {
    const doc = await uploadContactDocument('comp-1', 'contact-1', testFile(), 'rg');
    expect(doc.id).toBe('doc-1');

    expect(mockStorageUpload).toHaveBeenCalledTimes(1);
    const [path] = mockStorageUpload.mock.calls[0] as [string, File, unknown];
    expect(path).toMatch(/^comp-1\/clientes\/contact-1\/\d+-rg\.pdf$/);

    const insert = calls.find(
      (c) => c.table === 'contact_documents' && c.method === 'insert',
    );
    expect(insert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      document_type: 'rg',
      file_name: 'rg.pdf',
      mime_type: 'application/pdf',
      file_size_bytes: 19,
    });
    expect(String((insert?.args[0] as Record<string, unknown>).storage_path)).toMatch(
      /^comp-1\/clientes\/contact-1\//,
    );
  });

  it('si la subida falla (bucket inexistente), no registra metadatos y el error es claro', async () => {
    mockStorageUpload.mockResolvedValue({
      data: null,
      error: { message: 'Bucket not found' },
    });
    await expect(
      uploadContactDocument('comp-1', 'contact-1', testFile(), 'rg'),
    ).rejects.toThrow('contact-documents');
    expect(calls.some((c) => c.table === 'contact_documents')).toBe(false);
  });

  it('la descarga usa una URL firmada y la eliminación borra archivo y metadato', async () => {
    mockStorageCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://example.invalid/signed/rg.pdf' },
      error: null,
    });
    const url = await getDocumentDownloadUrl('comp-1/clientes/contact-1/rg.pdf');
    expect(url).toBe('https://example.invalid/signed/rg.pdf');
    expect(mockStorageCreateSignedUrl).toHaveBeenCalledWith(
      'comp-1/clientes/contact-1/rg.pdf',
      3600,
    );

    await deleteContactDocument('comp-1', 'doc-1', 'comp-1/clientes/contact-1/rg.pdf');
    expect(mockStorageRemove).toHaveBeenCalledWith(['comp-1/clientes/contact-1/rg.pdf']);
    expect(
      calls.some((c) => c.table === 'contact_documents' && c.method === 'delete'),
    ).toBe(true);
  });

  it('lista los documentos del contacto dentro de su empresa', async () => {
    results.set('contact_documents', {
      data: [{ id: 'doc-1', file_name: 'rg.pdf' }],
      error: null,
    });
    const docs = await listContactDocuments('comp-1', 'contact-1');
    expect(docs).toHaveLength(1);
    const eqCompany = calls.find(
      (c) => c.table === 'contact_documents' && c.method === 'eq' && c.args[0] === 'company_id',
    );
    expect(eqCompany?.args[1]).toBe('comp-1');
  });
});
