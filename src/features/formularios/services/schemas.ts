import { z } from 'zod';
import type { FormFieldDefinition, FormFieldType, FormType } from '../types';

/**
 * Esquemas Zod del módulo de formularios públicos (Etapa 16).
 *
 * El constructor de formularios (admin) valida la definición del
 * formulario; la página pública valida las respuestas contra un
 * esquema construido a partir de esa definición (buildPayloadSchema):
 * cada campo obligatorio debe venir rellenado. Los archivos no viajan
 * en el payload (son objetos File del navegador): su obligatoriedad
 * se comprueba aparte (requiredFileFieldsMissing).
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

/** Clave de campo: minúsculas, sin espacios (slug). */
export const fieldKeySchema = z
  .string()
  .trim()
  .min(1, 'La clave es obligatoria.')
  .max(60, 'La clave es demasiado larga.')
  .regex(/^[a-z0-9_]+$/, 'La clave solo admite letras minúsculas, números y guion bajo.');

export const formFieldDefinitionSchema = z
  .object({
    key: fieldKeySchema,
    label: z.string().trim().min(1, 'La etiqueta es obligatoria.').max(120),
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
        message: 'Un campo de lista necesita al menos una opción.',
      });
    }
  });

export type FormFieldDefinitionInput = z.infer<typeof formFieldDefinitionSchema>;

/** Definición completa de un formulario (constructor admin). */
export const publicFormSchema = z.object({
  type: z.enum(FORM_TYPES),
  title: z.string().trim().min(3, 'El título necesita al menos 3 caracteres.').max(200),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  expires_at: z.string().optional().or(z.literal('')),
  is_active: z.boolean(),
  fields_schema: z
    .array(formFieldDefinitionSchema)
    .min(1, 'El formulario necesita al menos un campo.')
    .max(40, 'El formulario no puede tener más de 40 campos.')
    .superRefine((fields, ctx) => {
      const seen = new Set<string>();
      for (const field of fields) {
        if (seen.has(field.key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `La clave "${field.key}" está repetida.`,
          });
          break;
        }
        seen.add(field.key);
      }
    }),
});

export type PublicFormFormValues = z.infer<typeof publicFormSchema>;

// ---------------------------------------------------------------------------
// Esquema dinámico de respuestas (página pública)
// ---------------------------------------------------------------------------

/**
 * Construye el esquema Zod de las respuestas a partir de la definición
 * de campos del formulario. Los campos de tipo file NO entran aquí
 * (sus valores son objetos File, no texto): su obligatoriedad se
 * comprueba con requiredFileFieldsMissing. Los valores son texto en
 * el formulario; coercePayloadValues convierte los numéricos antes de
 * guardar.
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
        validator = z.string().trim().max(120).email('Escribe un correo válido.');
        break;
      case 'phone':
        validator = z.string().trim().max(20);
        break;
      case 'date':
        validator = z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato AAAA-MM-DD.');
        break;
      case 'number':
        validator = z
          .string()
          .trim()
          .regex(/^-?\d+([.,]\d+)?$/, 'Escribe un número válido.');
        break;
      case 'select': {
        const options = field.options ?? [];
        validator = z
          .string()
          .refine((v) => options.includes(v), { message: 'Elige una opción válida.' });
        break;
      }
      case 'text':
      default:
        validator = z.string().trim().max(1000);
        break;
    }
    if (field.required) {
      if (field.type === 'text' || field.type === 'phone') {
        validator = (validator as z.ZodString).min(1, 'Este campo es obligatorio.');
      } else if (field.type !== 'email' && field.type !== 'date') {
        validator = validator.refine((v) => v.trim().length > 0, {
          message: 'Este campo es obligatorio.',
        });
      } else {
        // email/date: el validador ya rechaza el vacío (email inválido,
        // fecha sin formato); se refuerza el mensaje aquí.
        validator = validator.refine((v) => v.trim().length > 0, {
          message: 'Este campo es obligatorio.',
        });
      }
    } else {
      validator = validator.optional().or(z.literal('')) as unknown as z.ZodType<string>;
    }
    shape[field.key] = validator;
  }
  return z.object(shape) as unknown as z.ZodType<Record<string, string>, Record<string, string>>;
}

/** Campos de tipo file obligatorios sin archivo seleccionado. `files`
 * es un registro clave → archivo (o cualquier valor presente). */
export function requiredFileFieldsMissing(
  fields: FormFieldDefinition[],
  files: Record<string, unknown>,
): FormFieldDefinition[] {
  return fields.filter((f) => f.type === 'file' && f.required && files[f.key] === undefined);
}

/**
 * Convierte los valores del formulario al payload que se guarda:
 * los campos number se guardan como número; el resto, como texto
 * recortado (o null cuando el opcional viene vacío).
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

/** Valores iniciales vacíos para todos los campos de texto del formulario. */
export function emptyPayloadDefaults(fields: FormFieldDefinition[]): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const field of fields) {
    if (field.type !== 'file') defaults[field.key] = '';
  }
  return defaults;
}
