import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  getItemPhotoSignedUrl,
  hasPendingPhotos,
  isPendingPhotoPath,
  uploadItemPhoto,
} from '../../../src/features/vistorias/services/photos';
import type { InspectionItem } from '../../../src/features/vistorias/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

const DEMO_ITEM: InspectionItem = {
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

describe('fotos de itens de vistoria', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.storageCalls.length = 0;
    mock.results.clear();
    mock.storageBehavior.uploadError = null;
    mock.storageBehavior.signedUrl = 'https://example.invalid/firmado.jpg';
  });

  it('envia a foto ao bucket inspection-photos e salva o caminho real', async () => {
    const updated = { ...DEMO_ITEM, photo_storage_paths: ['comp-1/inspections/insp-1/123-grifo.jpg'] };
    mock.results.set('inspection_items', { single: { data: updated, error: null } });
    const file = new File(['foto'], 'grifo.jpg', { type: 'image/jpeg' });
    const result = await uploadItemPhoto('comp-1', DEMO_ITEM, file);
    expect(result.uploaded).toBe(true);
    expect(result.storagePath).toContain('comp-1/inspections/insp-1/');
    const uploadCall = mock.storageCalls.find(
      (c) => c.bucket === 'inspection-photos' && c.method === 'upload',
    );
    expect(uploadCall).toBeDefined();
    expect(result.item.photo_storage_paths).toEqual(['comp-1/inspections/insp-1/123-grifo.jpg']);
  });

  it('se o bucket não existe, salva a foto como pendente sem falhar', async () => {
    mock.storageBehavior.uploadError = { message: 'bucket inspection-photos não existe' };
    const updated = { ...DEMO_ITEM, photo_storage_paths: ['pendiente/grifo.jpg'] };
    mock.results.set('inspection_items', { single: { data: updated, error: null } });
    const file = new File(['foto'], 'grifo.jpg', { type: 'image/jpeg' });
    const result = await uploadItemPhoto('comp-1', DEMO_ITEM, file);
    expect(result.uploaded).toBe(false);
    expect(result.storagePath).toBe('pendiente/grifo.jpg');
    expect(result.item.photo_storage_paths).toEqual(['pendiente/grifo.jpg']);
  });

  it('uma foto pendente não tem URL assinada', async () => {
    expect(isPendingPhotoPath('pendiente/grifo.jpg')).toBe(true);
    expect(isPendingPhotoPath('comp-1/inspections/insp-1/grifo.jpg')).toBe(false);
    expect(await getItemPhotoSignedUrl('pendiente/grifo.jpg')).toBeNull();
    expect(await getItemPhotoSignedUrl('comp-1/inspections/insp-1/grifo.jpg')).toBe(
      'https://example.invalid/firmado.jpg',
    );
  });

  it('detecta itens com fotos pendentes de envio', () => {
    expect(hasPendingPhotos(DEMO_ITEM)).toBe(false);
    expect(hasPendingPhotos({ ...DEMO_ITEM, photo_storage_paths: ['pendiente/grifo.jpg'] })).toBe(true);
  });
});
