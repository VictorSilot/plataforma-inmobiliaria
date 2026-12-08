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
        room: 'Cocina',
        element: 'Grifo',
        condition: 'good',
        description: null,
        comparison_note: null,
        photo_storage_paths: [],
      },
    ],
  };

  it('acepta una vistoria de entrada válida con checklist', () => {
    expect(inspectionSchema.safeParse(valid).success).toBe(true);
  });

  it('acepta una vistoria periódica sin alquiler', () => {
    const parsed = inspectionSchema.safeParse({
      ...valid,
      type: 'periodic',
      rental_contract_id: null,
    });
    expect(parsed.success).toBe(true);
  });

  it('rechaza una vistoria de entrada sin ítems', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, items: [] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.join('.') === 'items')).toBe(true);
    }
  });

  it('rechaza una vistoria sin inmueble', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, property_id: '' });
    expect(parsed.success).toBe(false);
  });

  it('rechaza una fecha con formato inválido', () => {
    const parsed = inspectionSchema.safeParse({ ...valid, inspection_date: '01/12/2025' });
    expect(parsed.success).toBe(false);
  });
});

describe('inspectionItemSchema', () => {
  it('rechaza un ítem sin ambiente ni elemento', () => {
    expect(inspectionItemSchema.safeParse({ room: '', element: '', condition: 'good' }).success).toBe(false);
    expect(
      inspectionItemSchema.safeParse({ room: 'Cocina', element: 'Grifo', condition: 'good' }).success,
    ).toBe(true);
  });

  it('rechaza un estado fuera de la lista cerrada', () => {
    expect(
      inspectionItemSchema.safeParse({ room: 'Cocina', element: 'Grifo', condition: 'roto' }).success,
    ).toBe(false);
  });

  it('la nota de comparación es opcional', () => {
    const parsed = inspectionItemSchema.safeParse({
      room: 'Cocina',
      element: 'Grifo',
      condition: 'regular',
      comparison_note: 'Desgaste normal.',
    });
    expect(parsed.success).toBe(true);
  });
});

describe('checklist base', () => {
  it('la plantilla tiene ambientes y elementos, sin ítems repetidos', () => {
    const items = defaultChecklistItems();
    expect(items.length).toBeGreaterThan(10);
    const keys = new Set(items.map((item) => `${item.room}|||${item.element}`));
    expect(keys.size).toBe(items.length);
    expect(items.every((item) => item.condition === 'good')).toBe(true);
  });

  it('detecta ítems ya presentes para no duplicar la plantilla', () => {
    const items = defaultChecklistItems();
    expect(hasChecklistItem(items, { room: 'Cocina', element: 'Grifo' })).toBe(true);
    expect(hasChecklistItem(items, { room: 'Cocina', element: 'Horno' })).toBe(false);
    expect(hasChecklistItem(items, { room: 'cocina', element: 'GRIFO' })).toBe(true);
  });
});
