import { describe, expect, it } from 'vitest';
import { inspectionItemSchema, inspectionSchema } from '../../../src/features/vistorias/validation';
import { defaultChecklistItems, hasChecklistItem } from '../../../src/features/vistorias/services/checklist';

describe('inspectionSchema', () => {
  const valid = {
    property_id: '11111111-1111-4111-8111-111111111111',
    rental_contract_id: '99999999-9999-4999-8999-999999999901',
    type: 'entry',
    inspector_id: null,
    inspection_date: '2025-12-01T10:00',
    status: 'scheduled',
    general_notes: '',
    items: [
      {
        room: 'Cozinha',
        element: 'Torneira',
        condition: 'good',
        description: null,
        comparison_note: null,
        photo_storage_paths: [],
      },
    ],
  };

  it('aceita uma vistoria de entrada válida com checklist', () => {
    expect(inspectionSchema.safeParse(valid).success).toBe(true);
  });

  it('aceita uma vistoria periódica sem locação', () => {
    const parsed = inspectionSchema.safeParse({
      ...valid,
      type: 'periodic',
      rental_contract_id: null,
    });
    expect(parsed.success).toBe(true);
  });

  it('rejeita uma vistoria de entrada sem itens', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, items: [] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.join('.') === 'items')).toBe(true);
    }
  });

  it('rejeita uma vistoria sem imóvel', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, property_id: '' });
    expect(parsed.success).toBe(false);
  });

  it('rejeita uma data com formato inválido', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, inspection_date: '01/12/2025' });
    expect(parsed.success).toBe(false);
  });
});

describe('inspectionItemSchema', () => {
  it('rejeita um item sem ambiente nem elemento', () => {
    expect(inspectionItemSchema.safeParse({ room: '', element: '', condition: 'good' }).success).toBe(false);
    expect(
      inspectionItemSchema.safeParse({ room: 'Cozinha', element: 'Torneira', condition: 'good' }).success,
    ).toBe(true);
  });

  it('rejeita um estado fora da lista fechada', () => {
    expect(
      inspectionItemSchema.safeParse({ room: 'Cozinha', element: 'Torneira', condition: 'quebrado' }).success,
    ).toBe(false);
  });

  it('a nota de comparação é opcional', () => {
    const parsed = inspectionItemSchema.safeParse({
      room: 'Cozinha',
      element: 'Torneira',
      condition: 'regular',
      comparison_note: 'Desgaste normal.',
    });
    expect(parsed.success).toBe(true);
  });
});

describe('checklist base', () => {
  it('o modelo tem ambientes e elementos, sem itens repetidos', () => {
    const items = defaultChecklistItems();
    expect(items.length).toBeGreaterThan(10);
    const keys = new Set(items.map((item) => `${item.room}|||${item.element}`));
    expect(keys.size).toBe(items.length);
    expect(items.every((item) => item.condition === 'good')).toBe(true);
  });

  it('detecta itens já presentes para não duplicar o modelo', () => {
    const items = defaultChecklistItems();
    expect(hasChecklistItem(items, { room: 'Cozinha', element: 'Torneira' })).toBe(true);
    expect(hasChecklistItem(items, { room: 'Cozinha', element: 'Forno' })).toBe(false);
    expect(hasChecklistItem(items, { room: 'cozinha', element: 'TORNEIRA' })).toBe(true);
  });
});
