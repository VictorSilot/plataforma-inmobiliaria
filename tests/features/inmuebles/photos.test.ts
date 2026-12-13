import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockSupabase as mock, callsTo } from './mockClient';
import {
  getPhotoSignedUrl,
  isPendingPhoto,
  uploadPhoto,
  type UploadPhotoResult,
} from '@/features/inmuebles/services/photos';
import type { PropertyMedia } from '@/features/inmuebles/types';

vi.mock('@/lib/supabase', async () => {
  const { mockSupabase } = await import('./mockClient');
  return { requireSupabase: () => mockSupabase.client };
});

const COMPANY_ID = '11111111-1111-1111-1111-111111111111';

function media(overrides: Partial<PropertyMedia> = {}): PropertyMedia {
  return {
    id: 'media-1',
    company_id: COMPANY_ID,
    property_id: 'prop-1',
    media_type: 'photo',
    storage_path: `${COMPANY_ID}/properties/prop-1/foto.jpg`,
    file_name: 'foto.jpg',
    mime_type: 'image/jpeg',
    sort_order: 0,
    is_cover: true,
    caption: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('isPendingPhoto', () => {
  it('detecta os caminhos pendentes (upload ao Storage não concluído)', () => {
    expect(isPendingPhoto(media({ storage_path: 'pendiente/foto.jpg' }))).toBe(true);
    expect(isPendingPhoto(media())).toBe(false);
  });
});

describe('getPhotoSignedUrl', () => {
  it('retorna null para fotos pendentes (sem arquivo no Storage)', async () => {
    const url = await getPhotoSignedUrl(media({ storage_path: 'pendiente/foto.jpg' }));
    expect(url).toBeNull();
    expect(mock.storageCreateSignedUrl).not.toHaveBeenCalled();
  });

  it('pede URL assinada para fotos enviadas', async () => {
    const url = await getPhotoSignedUrl(media());
    expect(url).toBe('https://assinada.exemplo/foto.jpg');
    expect(mock.storageCreateSignedUrl).toHaveBeenCalled();
  });
});

describe('uploadPhoto', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
    vi.clearAllMocks();
  });

  it('envia ao Storage e salva o metadado com o caminho real', async () => {
    const inserted = media();
    mock.results.set('property_media', { single: { data: inserted, error: null } });
    const file = new File(['bytes'], 'fachada.jpg', { type: 'image/jpeg' });

    const result: UploadPhotoResult = await uploadPhoto(COMPANY_ID, 'prop-1', file);
    expect(result.uploaded).toBe(true);
    expect(mock.storageUpload).toHaveBeenCalledTimes(1);
    const inserts = callsTo(mock, 'property_media', 'insert');
    expect(inserts).toHaveLength(1);
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(String(payload.storage_path)).toContain('/properties/prop-1/');
    expect(payload.media_type).toBe('photo');
  });

  it('se o upload falhar, salva o metadado como pendente (degradação com graça)', async () => {
    mock.storageUpload.mockResolvedValueOnce({ data: null, error: { message: 'bucket não existe' } });
    const inserted = media({ storage_path: 'pendiente/fachada.jpg' });
    mock.results.set('property_media', { single: { data: inserted, error: null } });
    const file = new File(['bytes'], 'fachada.jpg', { type: 'image/jpeg' });

    const result = await uploadPhoto(COMPANY_ID, 'prop-1', file);
    expect(result.uploaded).toBe(false);
    const inserts = callsTo(mock, 'property_media', 'insert');
    const payload = inserts[0].args[0] as Record<string, unknown>;
    expect(String(payload.storage_path)).toBe('pendiente/fachada.jpg');
  });
});
