import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock } from './mockClient';
import {
  getRepairDocumentSignedUrl,
  isPendingDocument,
  uploadRepairDocument,
} from '@/features/reparaciones/services/documents';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

describe('isPendingDocument', () => {
  it('detecta las rutas pendientes (subida a Storage no completada)', () => {
    expect(isPendingDocument('pendiente/presupuesto.pdf')).toBe(true);
    expect(isPendingDocument(`${COMPANY_ID}/reparaciones/repair-1/presupuesto.pdf`)).toBe(false);
    expect(isPendingDocument(null)).toBe(false);
    expect(isPendingDocument(undefined)).toBe(false);
  });
});

describe('getRepairDocumentSignedUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('devuelve null para documentos pendientes (sin archivo en Storage)', async () => {
    const url = await getRepairDocumentSignedUrl('pendiente/presupuesto.pdf');
    expect(url).toBeNull();
    expect(mock.storageCreateSignedUrl).not.toHaveBeenCalled();
  });

  it('pide URL firmada para documentos subidos', async () => {
    const url = await getRepairDocumentSignedUrl(
      `${COMPANY_ID}/reparaciones/repair-1/presupuesto.pdf`,
    );
    expect(url).toBe('https://firmada.ejemplo/documento.pdf');
    expect(mock.storageCreateSignedUrl).toHaveBeenCalled();
  });
});

describe('uploadRepairDocument', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sube a Storage (bucket repair-documents) y devuelve la ruta real', async () => {
    const file = new File(['bytes'], 'presupuesto.pdf', { type: 'application/pdf' });
    const result = await uploadRepairDocument(COMPANY_ID, 'repair-1', file);
    expect(result.uploaded).toBe(true);
    expect(result.storagePath).toContain(`${COMPANY_ID}/reparaciones/repair-1/`);
    expect(mock.storageUpload).toHaveBeenCalledTimes(1);
  });

  it('si la subida falla, degrada con gracia a pendiente/<archivo>', async () => {
    mock.storageUpload.mockResolvedValueOnce({
      data: null,
      error: { message: 'bucket no existe' },
    });
    const file = new File(['bytes'], 'presupuesto.pdf', { type: 'application/pdf' });
    const result = await uploadRepairDocument(COMPANY_ID, 'repair-1', file);
    expect(result.uploaded).toBe(false);
    expect(result.storagePath).toBe('pendiente/presupuesto.pdf');
  });
});
