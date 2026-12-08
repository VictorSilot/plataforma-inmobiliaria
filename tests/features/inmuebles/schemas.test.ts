import { describe, expect, it } from 'vitest';
import { captureFormSchema, propertyFormSchema } from '@/features/inmuebles/services/schemas';

describe('propertyFormSchema', () => {
  it('acepta un inmueble mínimo válido', () => {
    const result = propertyFormSchema.safeParse({
      title: 'Casa de prueba',
      type: 'house',
      purpose: 'sale',
      status: 'capture',
      features: {},
    });
    expect(result.success).toBe(true);
  });

  it('rechaza título vacío y valores negativos', () => {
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

  it('rechaza un tipo fuera del enum', () => {
    const result = propertyFormSchema.safeParse({
      title: 'Casa',
      type: 'castillo',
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

  it('acepta una captación válida sin comisión (sin valor por defecto)', () => {
    const result = captureFormSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.commission_percent).toBeUndefined();
  });

  it('rechaza fin de vigencia anterior al inicio', () => {
    const result = captureFormSchema.safeParse({
      ...valid,
      start_date: '2026-12-10',
      end_date: '2026-12-01',
    });
    expect(result.success).toBe(false);
  });

  it('rechaza comisión mayor que 100', () => {
    const result = captureFormSchema.safeParse({ ...valid, commission_percent: 120 });
    expect(result.success).toBe(false);
  });

  it('rechaza captación sin corredor ni propietario', () => {
    const result = captureFormSchema.safeParse({ ...valid, broker_id: '', owner_id: '' });
    expect(result.success).toBe(false);
  });
});
