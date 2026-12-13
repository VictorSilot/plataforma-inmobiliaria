import { describe, expect, it } from 'vitest';
import {
  buildPayloadSchema,
  coercePayloadValues,
  emptyPayloadDefaults,
  requiredFileFieldsMissing,
} from '@/features/formularios/services/schemas';
import type { FormFieldDefinition } from '@/features/formularios/types';

const FIELDS: FormFieldDefinition[] = [
  { key: 'full_name', label: 'Nome completo', type: 'text', required: true },
  { key: 'email', label: 'E-mail', type: 'email', required: true },
  { key: 'phone', label: 'Telefone', type: 'phone', required: false },
  { key: 'budget', label: 'Orçamento (R$)', type: 'number', required: false },
  { key: 'proof_of_income', label: 'Comprovante de renda', type: 'file', required: true },
  { key: 'rg', label: 'RG', type: 'file', required: false },
];

describe('buildPayloadSchema', () => {
  it('a validação de campos obrigatórios bloqueia o envio vazio', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toContain('full_name');
      expect(paths).toContain('email');
      // Os opcionais e os arquivos não bloqueiam.
      expect(paths).not.toContain('phone');
      expect(paths).not.toContain('budget');
      expect(paths).not.toContain('proof_of_income');
    }
  });

  it('rejeita um e-mail inválido em um campo obrigatório', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({ full_name: 'Ana', email: 'nao-e-um-email' });
    expect(result.success).toBe(false);
  });

  it('aceita respostas completas e opcionais vazios', () => {
    const schema = buildPayloadSchema(FIELDS);
    const result = schema.safeParse({
      full_name: 'Ana de Teste',
      email: 'ana@teste.invalid',
      phone: '',
      budget: '',
    });
    expect(result.success).toBe(true);
  });

  it('rejeita um número não numérico e aceita um válido', () => {
    const schema = buildPayloadSchema(FIELDS);
    expect(schema.safeParse({ full_name: 'Ana', email: 'a@b.invalid', budget: 'muito' }).success).toBe(false);
    expect(schema.safeParse({ full_name: 'Ana', email: 'a@b.invalid', budget: '1500' }).success).toBe(true);
  });

  it('rejeita uma opção fora da lista em um campo select', () => {
    const selectFields: FormFieldDefinition[] = [
      {
        key: 'property_type',
        label: 'Tipo de imóvel',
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
  it('converte os campos number para número e os opcionais vazios para null', () => {
    const payload = coercePayloadValues(FIELDS, {
      full_name: '  Ana  ',
      email: 'ana@teste.invalid',
      phone: '',
      budget: '2500',
    });
    expect(payload).toEqual({
      full_name: 'Ana',
      email: 'ana@teste.invalid',
      phone: null,
      budget: 2500,
    });
    // Os arquivos não vão no payload.
    expect(payload).not.toHaveProperty('proof_of_income');
  });

  it('emptyPayloadDefaults retorna vazio para os campos de texto', () => {
    expect(emptyPayloadDefaults(FIELDS)).toEqual({
      full_name: '',
      email: '',
      phone: '',
      budget: '',
    });
  });
});

describe('requiredFileFieldsMissing', () => {
  it('aponta somente os arquivos obrigatórios sem anexo', () => {
    const missing = requiredFileFieldsMissing(FIELDS, {
      proof_of_income: { name: 'comprovante.pdf' },
    });
    // proof_of_income já está; rg é opcional: não falta nada obrigatório.
    expect(missing).toHaveLength(0);

    const missing2 = requiredFileFieldsMissing(FIELDS, {});
    expect(missing2.map((f) => f.key)).toEqual(['proof_of_income']);
  });
});
