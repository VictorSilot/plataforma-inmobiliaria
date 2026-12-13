import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  CASE_DOCUMENTS_BUCKET,
  getCaseDocumentSignedUrl,
  isPendingDocument,
  uploadCaseDocument,
} from '../../../src/features/pericias/services/documents';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

beforeEach(() => {
  mock.calls.length = 0;
  mock.storageCalls.length = 0;
  mock.storageBehavior.uploadError = null;
  mock.storageBehavior.signedUrl = 'https://example.invalid/firmado.pdf';
  mock.from.mockClear();
  mock.storageFrom.mockClear();
});

function makeFile(name: string): File {
  return new File(['conteúdo de teste'], name, { type: 'application/pdf' });
}

describe('perícias: documentos do processo (bucket case-documents)', () => {
  it('envia ao bucket case-documents com o caminho da empresa e o processo', async () => {
    const result = await uploadCaseDocument('comp-1', 'case-1', makeFile('despacho.pdf'));
    expect(result.uploaded).toBe(true);
    expect(result.storagePath).toMatch(/^comp-1\/pericias\/case-1\/\d+-despacho\.pdf$/);
    expect(mock.storageCalls).toHaveLength(1);
    expect(mock.storageCalls[0].bucket).toBe(CASE_DOCUMENTS_BUCKET);
    expect(mock.storageCalls[0].method).toBe('upload');
  });

  it('se Storage falha, degrada a pendiente/… sem inventar uma URL', async () => {
    mock.storageBehavior.uploadError = new Error('Bucket não encontrado');
    const result = await uploadCaseDocument('comp-1', 'case-1', makeFile('despacho.pdf'));
    expect(result.uploaded).toBe(false);
    expect(result.storagePath).toBe('pendiente/despacho.pdf');
    expect(isPendingDocument(result.storagePath)).toBe(true);
  });

  it('um caminho pendente não pede URL assinada', async () => {
    const url = await getCaseDocumentSignedUrl('pendiente/despacho.pdf');
    expect(url).toBeNull();
    expect(mock.storageCalls).toHaveLength(0);
  });

  it('um caminho real pede URL assinada no bucket case-documents', async () => {
    const url = await getCaseDocumentSignedUrl('comp-1/pericias/case-1/123-despacho.pdf');
    expect(url).toBe('https://example.invalid/firmado.pdf');
    expect(mock.storageCalls).toHaveLength(1);
    expect(mock.storageCalls[0].bucket).toBe(CASE_DOCUMENTS_BUCKET);
    expect(mock.storageCalls[0].method).toBe('createSignedUrl');
  });

  it('sem caminho não há URL', async () => {
    expect(await getCaseDocumentSignedUrl(null)).toBeNull();
    expect(await getCaseDocumentSignedUrl(undefined)).toBeNull();
    expect(await getCaseDocumentSignedUrl('')).toBeNull();
  });
});
