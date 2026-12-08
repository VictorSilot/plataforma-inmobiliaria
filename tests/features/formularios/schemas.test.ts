import { describe, expect, it } from 'vitest';
import {
  buildPayloadSchema,
  coercePayloadValues,
  emptyPayloadDefaults,
  requiredFileFieldsMissing,
} from '@/features/formularios/services/schemas';
import type { FormFieldDefinition } from '@/features/formularios/types';

const FIELDS: FormFieldDefinition[] = [
  { key: 'full_name', label: 'Nombre completo', type: 'text', required: true },
  { key: 'email', label: 'Correo electrónico', type: 'email', required: true },
  { key: 'phone', label: 'Teléfono', type: 'phone', required: false },
  { key: 'budget', label: 'Presupuesto (R$)', type: 'number', required: false },
  { key: 'proof_of_income', label: 'Comprobante de ingresos', type: 'file', required: true },
  { key: 'rg', label: 'RG', type: 'file', required: false },
];

describe('buildPayloadSchema', () => {
  it('la validación de campos obligatorios bloquea el envío vacío', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toContain('full_name');
      expect(paths).toContain('email');
      // Los opcionales y los archivos no bloquean.
      expect(paths).not.toContain('phone');
      expect(paths).not.toContain('budget');
      expect(paths).not.toContain('proof_of_income');
    }
  });

  it('rechaza un correo inválido en un campo obligatorio', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({ full_name: 'Ana', email: 'no-es-un-correo' });
    expect(result.success).toBe(false);
  });

  it('acepta respuestas completas y opcionales vacíos', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({
      full_name: 'Ana de Prueba',
      email: 'ana@prueba.invalid',
      phone: '',
      budget: '',
    });
    expect(result.success).toBe(true);
  });

  it('rechaza un número no numérico y acepta uno válido', () => {
    const schema = buildPayloadSchema(FIELDS);
    expect(schema.safeParse({ full_name: 'Ana', email: 'a@b.invalid', budget: 'mucho' }).success).toBe(false);
    expect(schema.safeParse({ full_name: 'Ana', email: 'a@b.invalid', budget: '1500' }).success).toBe(true);
  });

  it('rechaza una opción fuera de la lista en un campo select', () => {
    const selectFields: FormFieldDefinition[] = [
      {
        key: 'property_type',
        label: 'Tipo de inmueble',
        type: 'select',
        required: true,
        options: ['Casa', 'Apartamento'],
      },
    ];
    const schema = buildPayloadSchema(selectFields);
    expect(schema.safeParse({ property_type: 'Terreno' }).success).toBe(false);
    expect(schema.safeParse({ property_type: 'Casa' }).success).toBe(true);
  });
});

describe('coercePayloadValues', () => {
  it('convierte los campos number a número y los opcionales vacíos a null', () => {
    const payload = coercePayloadValues(FIELDS, {
      full_name: '  Ana  ',
      email: 'ana@prueba.invalid',
      phone: '',
      budget: '2500',
    });
    expect(payload).toEqual({
      full_name: 'Ana',
      email: 'ana@prueba.invalid',
      phone: null,
      budget: 2500,
    });
    // Los archivos no van en el payload.
    expect(payload).not.toHaveProperty('proof_of_income');
  });

  it('emptyPayloadDefaults devuelve vacío para los campos de texto', () => {
    expect(emptyPayloadDefaults(FIELDS)).toEqual({
      full_name: '',
      email: '',
      phone: '',
      budget: '',
    });
  });
});

describe('requiredFileFieldsMissing', () => {
  it('señala solo los archivos obligatorios sin adjuntar', () => {
    const missing = requiredFileFieldsMissing(FIELDS, {
      proof_of_income: { name: 'comprobante.pdf' },
    });
    // proof_of_income ya está; rg es opcional: no falta nada obligatorio.
    expect(missing).toHaveLength(0);

    const missing2 = requiredFileFieldsMissing(FIELDS, {});
    expect(missing2.map((f) => f.key)).toEqual(['proof_of_income']);
  });
});
