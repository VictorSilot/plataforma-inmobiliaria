import { z } from 'zod';

/**
 * Validación de evaluaciones y comparables (Etapa 10).
 *
 * Los campos numéricos se convierten con valueAsNumber / setValueAs al
 * registrarlos (sin .default() ni z.coerce, para que el tipo de entrada
 * y el de salida coincidan, como en alquileres/validation.ts).
 *
 * La fuente del comparable es OBLIGATORIA: sin fuente no hay
 * comparable válido ni cálculo posible. El valor del comparable
 * también es obligatorio y mayor que 0.
 */

export const valuationSchema = z.object({
  property_id: z.string().uuid('Selecciona el inmueble.').optional().nullable(),
  requester_id: z.string().uuid('Selecciona el solicitante.'),
  appraiser_id: z.string().uuid('Selecciona el evaluador.').optional().nullable(),
  purpose: z.enum(['sale', 'purchase', 'rent', 'judicial', 'financing', 'insurance', 'inventory', 'other']),
  method: z.enum(['comparative', 'income', 'cost', 'mixed']),
  indice_referencia: z
    .string()
    .max(200, 'El índice de referencia no puede superar 200 caracteres.')
    .optional()
    .nullable(),
  fuente_datos_mercado: z
    .string()
    .max(200, 'La fuente de los datos de mercado no puede superar 200 caracteres.')
    .optional()
    .nullable(),
  conclusion_notes: z
    .string()
    .max(4000, 'La fundamentación no puede superar 4000 caracteres.')
    .optional()
    .nullable(),
});

export type ValuationFormValues = z.infer<typeof valuationSchema>;

export const comparableSchema = z.object({
  valuation_id: z.string().uuid().optional().nullable(),
  property_id: z.string().uuid().optional().nullable(),
  source: z.enum(['portal', 'internal', 'registry', 'broker', 'other'], {
    error: 'La fuente del comparable es obligatoria: sin fuente no se puede usar en el cálculo.',
  }),
  address_neighborhood: z
    .string()
    .max(120, 'El barrio no puede superar 120 caracteres.')
    .optional()
    .nullable(),
  address_city: z.string().max(120, 'La ciudad no puede superar 120 caracteres.').optional().nullable(),
  type: z
    .enum(['house', 'apartment', 'land', 'commercial', 'rural', 'studio', 'townhouse', 'other'])
    .optional()
    .nullable(),
  total_area_m2: z.number().positive('El área total debe ser mayor que 0.').optional().nullable(),
  built_area_m2: z.number().positive('El área construida debe ser mayor que 0.').optional().nullable(),
  bedrooms: z
    .number()
    .int('Los dormitorios deben ser un número entero.')
    .min(0, 'Los dormitorios no pueden ser negativos.')
    .optional()
    .nullable(),
  condition: z.enum(['new', 'excellent', 'good', 'regular', 'needs_renovation']).optional().nullable(),
  value: z.number().positive('El valor del comparable debe ser mayor que 0.'),
  reference_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de referencia debe tener formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  source_url: z
    .string()
    .max(500, 'La URL de la fuente no puede superar 500 caracteres.')
    .optional()
    .nullable(),
  notes: z.string().max(2000, 'Las notas no pueden superar 2000 caracteres.').optional().nullable(),
});

export type ComparableFormValues = z.infer<typeof comparableSchema>;

/**
 * Ajuste de un comparable dentro del cálculo: importe en R$ (puede
 * ser negativo) y motivo en palabras del evaluador. El motivo es
 * obligatorio cuando el ajuste es distinto de 0: un ajuste sin motivo
 * no queda en la memoria de cálculo.
 */
export const adjustmentSchema = z
  .object({
    adjustment_amount: z.number(),
    adjustment_reason: z
      .string()
      .max(500, 'El motivo del ajuste no puede superar 500 caracteres.')
      .optional()
      .nullable(),
  })
  .refine(
    (data) =>
      data.adjustment_amount === 0 ||
      Boolean(data.adjustment_reason && data.adjustment_reason.trim().length > 0),
    {
      message: 'Indica el motivo del ajuste (por ejemplo: estado de conservación, reforma, ubicación).',
      path: ['adjustment_reason'],
    },
  );

export type AdjustmentFormValues = z.infer<typeof adjustmentSchema>;

/** Valor concluido por el evaluador, con su fundamentación. */
export const conclusionSchema = z.object({
  conclusion_value: z.number().positive('El valor concluido debe ser mayor que 0.'),
  conclusion_notes: z
    .string()
    .max(4000, 'La fundamentación no puede superar 4000 caracteres.')
    .optional()
    .nullable(),
});

export type ConclusionFormValues = z.infer<typeof conclusionSchema>;
