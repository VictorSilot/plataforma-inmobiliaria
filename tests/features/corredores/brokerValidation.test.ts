import { describe, expect, it } from 'vitest';
import { brokerSchema } from '@/features/corredores/validation';

describe('brokerSchema (ficha de corredor, Etapa 5)', () => {
  const valid = {
    user_id: '33333333-3333-4333-8333-333333333333',
    creci: '012345',
    creci_state: 'MS',
    specialties: ['sale', 'rent'],
    status: 'active',
    hired_at: '2025-01-15',
    documents: [],
  };

  it('acepta una ficha válida', () => {
    const parsed = brokerSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it('exige el número de CRECI', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci: '  ' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.path).toEqual(['creci']);
    }
  });

  it('exige el usuario vinculado (uuid)', () => {
    const parsed = brokerSchema.safeParse({ ...valid, user_id: 'no-es-uuid' });
    expect(parsed.success).toBe(false);
  });

  it('acepta la UF en minúsculas (el servicio la guarda en mayúsculas)', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci_state: 'ms' });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.creci_state).toBe('ms');
    }
  });

  it('rechaza una UF de más de 2 letras', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci_state: 'MSS' });
    expect(parsed.success).toBe(false);
  });

  it('rechaza una especialidad fuera de la lista del modelo', () => {
    const parsed = brokerSchema.safeParse({ ...valid, specialties: ['submarinismo'] });
    expect(parsed.success).toBe(false);
  });

  it('acepta una ficha sin especialidades ni documentos (el formulario y el servicio rellenan los valores por defecto)', () => {
    const parsed = brokerSchema.safeParse({
      user_id: valid.user_id,
      creci: '065432',
      creci_state: 'MS',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.specialties).toBeUndefined();
      expect(parsed.data.documents).toBeUndefined();
      expect(parsed.data.status).toBeUndefined();
    }
  });

  it('exige nombre y ruta en cada documento profesional', () => {
    const parsed = brokerSchema.safeParse({
      ...valid,
      documents: [{ document_type: 'creci_card', file_name: '', storage_path: '' }],
    });
    expect(parsed.success).toBe(false);
  });

  it('acepta un documento profesional con sus metadatos', () => {
    const parsed = brokerSchema.safeParse({
      ...valid,
      documents: [
        {
          document_type: 'creci_card',
          file_name: 'creci-frente.pdf',
          storage_path: 'empresa/brokers/creci-frente.pdf',
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});
