import { describe, expect, it } from 'vitest';
import { captureFormSchema, propertyFormSchema } from '@/features/inmuebles/services/schemas';

describe('propertyFormSchema', () => {
  it('aceita um imóvel mínimo válido', () => {
    const result = propertyFormSchema.safeParse({
      title: 'Casa de teste',
      type: 'house',
      purpose: 'sale',
      status: 'capture',
      features: {},
    });
    expect(result.success).toBe(true);
  });

  it('rejeita título vazio e valores negativos', () => {
    const result = propertyFormSchema.safeParse({
      title: '',
      type: 'house',
      purpose: 'sale',
      status: 'capture',
      sale_price: -100,
      features: {},
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('title');
      expect(paths).toContain('sale_price');
    }
  });

  it('rejeita um tipo fora do enum', () => {
    const result = propertyFormSchema.safeParse({
      title: 'Casa',
      type: 'castelo',
      purpose: 'sale',
      status: 'capture',
      features: {},
    });
    expect(result.success).toBe(false);
  });
});

describe('captureFormSchema', () => {
  const valid = {
    property_id: 'prop-1',
    broker_id: 'broker-1',
    owner_id: 'owner-1',
    capture_date: '2026-12-08',
    exclusivity: 'non_exclusive' as const,
  };

  it('aceita uma captação válida sem comissão (sem valor padrão)', () => {
    const result = captureFormSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.commission_percent).toBeUndefined();
  });

  it('rejeita fim de vigência anterior ao início', () => {
    const result = captureFormSchema.safeParse({
      ...valid,
      start_date: '2026-12-10',
      end_date: '2026-12-01',
    });
    expect(result.success).toBe(false);
  });

  it('rejeita comissão maior que 100', () => {
    const result = captureFormSchema.safeParse({ ...valid, commission_percent: 120 });
    expect(result.success).toBe(false);
  });

  it('rejeita captação sem corretor nem proprietário', () => {
    const result = captureFormSchema.safeParse({ ...valid, broker_id: '', owner_id: '' });
    expect(result.success).toBe(false);
  });
});
