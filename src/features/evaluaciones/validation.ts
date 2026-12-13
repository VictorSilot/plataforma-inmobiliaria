import { z } from 'zod';

/**
 * Validação de avaliações e comparáveis (Etapa 10).
 *
 * Os campos numéricos são convertidos com valueAsNumber / setValueAs ao
 * registrá-los (sem .default() nem z.coerce, para que o tipo de entrada
 * e o de saída coincidam, como em alquileres/validation.ts).
 *
 * A fonte do comparável é OBRIGATÓRIA: sem fonte não há
 * comparável válido nem cálculo possível. O valor do comparável
 * também é obrigatório e maior que 0.
 */

export const valuationSchema = z.object({
  property_id: z.string().uuid('Selecione o imóvel.').optional().nullable(),
  requester_id: z.string().uuid('Selecione o solicitante.'),
  appraiser_id: z.string().uuid('Selecione o avaliador.').optional().nullable(),
  purpose: z.enum(['sale', 'purchase', 'rent', 'judicial', 'financing', 'insurance', 'inventory', 'other']),
  method: z.enum(['comparative', 'income', 'cost', 'mixed']),
  indice_referencia: z
    .string()
    .max(200, 'O índice de referência não pode ultrapassar 200 caracteres.')
    .optional()
    .nullable(),
  fuente_datos_mercado: z
    .string()
    .max(200, 'A fonte dos dados de mercado não pode ultrapassar 200 caracteres.')
    .optional()
    .nullable(),
  conclusion_notes: z
    .string()
    .max(4000, 'A fundamentação não pode ultrapassar 4000 caracteres.')
    .optional()
    .nullable(),
});

export type ValuationFormValues = z.infer<typeof valuationSchema>;

export const comparableSchema = z.object({
  valuation_id: z.string().uuid().optional().nullable(),
  property_id: z.string().uuid().optional().nullable(),
  source: z.enum(['portal', 'internal', 'registry', 'broker', 'other'], {
    error: 'A fonte do comparável é obrigatória: sem fonte não pode ser usado no cálculo.',
  }),
  address_neighborhood: z
    .string()
    .max(120, 'O bairro não pode ultrapassar 120 caracteres.')
    .optional()
    .nullable(),
  address_city: z.string().max(120, 'A cidade não pode ultrapassar 120 caracteres.').optional().nullable(),
  type: z
    .enum(['house', 'apartment', 'land', 'commercial', 'rural', 'studio', 'townhouse', 'other'])
    .optional()
    .nullable(),
  total_area_m2: z.number().positive('A área total deve ser maior que 0.').optional().nullable(),
  built_area_m2: z.number().positive('A área construída deve ser maior que 0.').optional().nullable(),
  bedrooms: z
    .number()
    .int('Os quartos devem ser um número inteiro.')
    .min(0, 'Os quartos não podem ser negativos.')
    .optional()
    .nullable(),
  condition: z.enum(['new', 'excellent', 'good', 'regular', 'needs_renovation']).optional().nullable(),
  value: z.number().positive('O valor do comparável deve ser maior que 0.'),
  reference_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de referência deve ter o formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  source_url: z
    .string()
    .max(500, 'A URL da fonte não pode ultrapassar 500 caracteres.')
    .optional()
    .nullable(),
  notes: z.string().max(2000, 'As notas não podem ultrapassar 2000 caracteres.').optional().nullable(),
});

export type ComparableFormValues = z.infer<typeof comparableSchema>;

/**
 * Ajuste de um comparável dentro do cálculo: valor em R$ (pode
 * ser negativo) e motivo em palavras do avaliador. O motivo é
 * obrigatório quando o ajuste é diferente de 0: um ajuste sem motivo
 * não fica na memória de cálculo.
 */
export const adjustmentSchema = z
  .object({
    adjustment_amount: z.number(),
    adjustment_reason: z
      .string()
      .max(500, 'O motivo do ajuste não pode ultrapassar 500 caracteres.')
      .optional()
      .nullable(),
  })
  .refine(
    (data) =>
      data.adjustment_amount === 0 ||
      Boolean(data.adjustment_reason && data.adjustment_reason.trim().length > 0),
    {
      message: 'Indique o motivo do ajuste (por exemplo: estado de conservação, reforma, localização).',
      path: ['adjustment_reason'],
    },
  );

export type AdjustmentFormValues = z.infer<typeof adjustmentSchema>;

/** Valor concluído pelo avaliador, com sua fundamentação. */
export const conclusionSchema = z.object({
  conclusion_value: z.number().positive('O valor concluído deve ser maior que 0.'),
  conclusion_notes: z
    .string()
    .max(4000, 'A fundamentação não pode ultrapassar 4000 caracteres.')
    .optional()
    .nullable(),
});

export type ConclusionFormValues = z.infer<typeof conclusionSchema>;
