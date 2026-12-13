import { describe, expect, it } from 'vitest';
import { brokerSchema } from '@/features/corredores/validation';

describe('brokerSchema (ficha de corretor, Etapa 5)', () => {
  const valid = {
    user_id: '33333333-3333-4333-8333-333333333333',
    creci: '012345',
    creci_state: 'MS',
    specialties: ['sale', 'rent'],
    status: 'active',
    hired_at: '2025-01-15',
    documents: [],
  };

  it('aceita uma ficha válida', () => {
    const parsed = brokerSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it('exige o número do CRECI', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci: '  ' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.path).toEqual(['creci']);
    }
  });

  it('exige o usuário vinculado (uuid)', () => {
    const parsed = brokerSchema.safeParse({ ...valid, user_id: 'nao-e-uuid' });
    expect(parsed.success).toBe(false);
  });

  it('aceita a UF em minúsculas (o serviço a salva em maiúsculas)', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci_state: 'ms' });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.creci_state).toBe('ms');
    }
  });

  it('rejeita uma UF com mais de 2 letras', () => {
    const parsed = brokerSchema.safeParse({ ...valid, creci_state: 'MSS' });
    expect(parsed.success).toBe(false);
  });

  it('rejeita uma especialidade fora da lista do modelo', () => {
    const parsed = brokerSchema.safeParse({ ...valid, specialties: ['submarinismo'] });
    expect(parsed.success).toBe(false);
  });

  it('aceita uma ficha sem especialidades nem documentos (o formulário e o serviço preenchem os valores padrão)', () => {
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

  it('exige nome e caminho em cada documento profissional', () => {
    const parsed = brokerSchema.safeParse({
      ...valid,
      documents: [{ document_type: 'creci_card', file_name: '', storage_path: '' }],
    });
    expect(parsed.success).toBe(false);
  });

  it('aceita um documento profissional com seus metadados', () => {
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
