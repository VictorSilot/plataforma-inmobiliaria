import { z } from 'zod';
import type { FormFieldDefinition, FormFieldType, FormType } from '../types';

/**
 * Esquemas Zod do módulo de formulários públicos (Etapa 16).
 *
 * O construtor de formulários (admin) valida a definição do
 * formulário; a página pública valida as respostas contra um
 * esquema construído a partir dessa definição (buildPayloadSchema):
 * cada campo obrigatório deve vir preenchido. Os arquivos não viajam
 * no payload (são objetos File do navegador): sua obrigatoriedade
 * é verificada à parte (requiredFileFieldsMissing).
 */

export const FORM_TYPES: FormType[] = [
  'rental_candidate',
  'buyer',
  'owner',
  'capture',
  'valuation_request',
];

export const FORM_FIELD_TYPES: FormFieldType[] = [
  'text',
  'email',
  'phone',
  'date',
  'number',
  'select',
  'file',
];

/** Chave de campo: minúsculas, sem espaços (slug). */
export const fieldKeySchema = z
  .string()
  .trim()
  .min(1, 'A chave é obrigatória.')
  .max(60, 'A chave é longa demais.')
  .regex(/^[a-z0-9_]+$/, 'A chave só admite letras minúsculas, números e sublinhado.');

export const formFieldDefinitionSchema = z
  .object({
    key: fieldKeySchema,
    label: z.string().trim().min(1, 'O rótulo é obrigatório.').max(120),
    type: z.enum(FORM_FIELD_TYPES),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1)).max(30).optional(),
    placeholder: z.string().trim().max(120).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'select' && (!field.options || field.options.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Um campo de lista precisa de pelo menos uma opção.',
      });
    }
  });

export type FormFieldDefinitionInput = z.infer<typeof formFieldDefinitionSchema>;

/** Definição completa de um formulário (construtor admin). */
export const publicFormSchema = z.object({
  type: z.enum(FORM_TYPES),
  title: z.string().trim().min(3, 'O título precisa de pelo menos 3 caracteres.').max(200),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  expires_at: z.string().optional().or(z.literal('')),
  is_active: z.boolean(),
  fields_schema: z
    .array(formFieldDefinitionSchema)
    .min(1, 'O formulário precisa de pelo menos um campo.')
    .max(40, 'O formulário não pode ter mais de 40 campos.')
    .superRefine((fields, ctx) => {
      const seen = new Set<string>();
      for (const field of fields) {
        if (seen.has(field.key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `A chave "${field.key}" está repetida.`,
          });
          break;
        }
        seen.add(field.key);
      }
    }),
});

export type PublicFormFormValues = z.infer<typeof publicFormSchema>;

// ---------------------------------------------------------------------------
// Esquema dinâmico de respostas (página pública)
// ---------------------------------------------------------------------------

/**
 * Constrói o esquema Zod das respostas a partir da definição
 * de campos do formulário. Os campos do tipo file NÃO entram aqui
 * (seus valores são objetos File, não texto): sua obrigatoriedade é
 * verificada com requiredFileFieldsMissing. Os valores são texto no
 * formulário; coercePayloadValues converte os numéricos antes de
 * salvar.
 */
export function buildPayloadSchema(
  fields: FormFieldDefinition[],
): z.ZodType<Record<string, string>, Record<string, string>> {
  const shape: Record<string, z.ZodType<string>> = {};
  for (const field of fields) {
    if (field.type === 'file') continue;
    let validator: z.ZodType<string>;
    switch (field.type) {
      case 'email':
        validator = z.string().trim().max(120).email('Digite um e-mail válido.');
        break;
      case 'phone':
        validator = z.string().trim().max(20);
        break;
      case 'date':
        validator = z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'A data deve ter o formato AAAA-MM-DD.');
        break;
      case 'number':
        validator = z
          .string()
          .trim()
          .regex(/^-?\d+([.,]\d+)?$/, 'Digite um número válido.');
        break;
      case 'select': {
        const options = field.options ?? [];
        validator = z
          .string()
          .refine((v) => options.includes(v), { message: 'Escolha uma opção válida.' });
        break;
      }
      case 'text':
      default:
        validator = z.string().trim().max(1000);
        break;
    }
    if (field.required) {
      if (field.type === 'text' || field.type === 'phone') {
        validator = (validator as z.ZodString).min(1, 'Este campo é obrigatório.');
      } else if (field.type !== 'email' && field.type !== 'date') {
        validator = validator.refine((v) => v.trim().length > 0, {
          message: 'Este campo é obrigatório.',
        });
      } else {
        // email/date: o validador já rejeita o vazio (e-mail inválido,
        // data sem formato); a mensagem é reforçada aqui.
        validator = validator.refine((v) => v.trim().length > 0, {
          message: 'Este campo é obrigatório.',
        });
      }
    } else {
      validator = validator.optional().or(z.literal('')) as unknown as z.ZodType<string>;
    }
    shape[field.key] = validator;
  }
  return z.object(shape) as unknown as z.ZodType<Record<string, string>, Record<string, string>>;
}

/** Campos do tipo file obrigatórios sem arquivo selecionado. `files`
 * é um registro chave → arquivo (ou qualquer valor presente). */
export function requiredFileFieldsMissing(
  fields: FormFieldDefinition[],
  files: Record<string, unknown>,
): FormFieldDefinition[] {
  return fields.filter((f) => f.type === 'file' && f.required && files[f.key] === undefined);
}

/**
 * Converte os valores do formulário para o payload que é salvo:
 * os campos number são salvos como número; o resto, como texto
 * aparado (ou null quando o opcional vem vazio).
 */
export function coercePayloadValues(
  fields: FormFieldDefinition[],
  values: Record<string, string>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === 'file') continue;
    const raw = values[field.key];
    if (raw === undefined || raw === '') {
      payload[field.key] = null;
      continue;
    }
    if (field.type === 'number') {
      payload[field.key] = Number(String(raw).replace(',', '.'));
    } else {
      payload[field.key] = String(raw).trim();
    }
  }
  return payload;
}

/** Valores iniciais vazios para todos os campos de texto do formulário. */
export function emptyPayloadDefaults(fields: FormFieldDefinition[]): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const field of fields) {
    if (field.type !== 'file') defaults[field.key] = '';
  }
  return defaults;
}
