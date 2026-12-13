import { z } from 'zod';
import { PROPERTY_FEATURE_LABELS } from '../types';

/** Validação do formulário de imóvel (React Hook Form + Zod). */
export const propertyFormSchema = z.object({
    code: z.string().max(20, 'O código tem no máximo 20 caracteres.').optional(),
    title: z.string().trim().min(3, 'O título é obrigatório (mínimo de 3 caracteres).'),
    description: z.string().optional(),
    type: z.enum(['house', 'apartment', 'land', 'commercial', 'rural', 'studio', 'townhouse', 'other']),
    purpose: z.enum(['sale', 'rent', 'sale_and_rent', 'administration', 'appraisal', 'capture']),
    status: z.enum([
      'available',
      'reserved',
      'rented',
      'sold',
      'under_negotiation',
      'capture',
      'inactive',
      'archived',
    ]),
    condition: z
      .enum(['new', 'excellent', 'good', 'regular', 'needs_renovation'])
      .optional()
      .nullable(),
    owner_id: z.string().optional(),
    address_street: z.string().optional(),
    address_number: z.string().optional(),
    address_complement: z.string().optional(),
    address_neighborhood: z.string().optional(),
    address_city: z.string().optional(),
    address_state: z.string().max(2, 'A UF tem 2 letras.').optional(),
    address_zip_code: z.string().optional(),
    registration_number: z.string().optional(),
    iptu_number: z.string().optional(),
    iptu_value: z.coerce.number().nonnegative('O valor deve ser 0 ou maior.').optional().nullable(),
    total_area_m2: z.coerce.number().positive('A área deve ser maior que 0.').optional().nullable(),
    built_area_m2: z.coerce.number().positive('A área deve ser maior que 0.').optional().nullable(),
    bedrooms: z.coerce.number().int().min(0).optional(),
    suites: z.coerce.number().int().min(0).optional(),
    bathrooms: z.coerce.number().int().min(0).optional(),
    garages: z.coerce.number().int().min(0).optional(),
    features: z.object(
      Object.fromEntries(
        Object.keys(PROPERTY_FEATURE_LABELS).map((key) => [key, z.boolean().optional()]),
      ) as Record<keyof typeof PROPERTY_FEATURE_LABELS, z.ZodOptional<z.ZodBoolean>>,
    ),
    sale_price: z.coerce.number().nonnegative('O valor deve ser 0 ou maior.').optional().nullable(),
    rent_price: z.coerce.number().nonnegative('O valor deve ser 0 ou maior.').optional().nullable(),
    condo_fee: z.coerce.number().nonnegative('O valor deve ser 0 ou maior.').optional().nullable(),
    acepta_permuta: z.boolean().optional(),
    acepta_financiacion: z.boolean().optional(),
    entrada_minima: z.coerce.number().nonnegative().optional().nullable(),
  });
  // Nota: o preço de venda é exigido antes de publicar (validação na
  // app, modelo §5.1), mas a captação em andamento pode ser salva sem
  // preço. A regra de publicação se aplica na Etapa 13 (portal).

export type PropertyFormValues = z.infer<typeof propertyFormSchema>;

/** Validação do formulário de captação. */
export const captureFormSchema = z
  .object({
    property_id: z.string().min(1, 'Selecione o imóvel.'),
    broker_id: z.string().min(1, 'Selecione o corretor captador.'),
    owner_id: z.string().min(1, 'Selecione o proprietário que autoriza.'),
    capture_date: z.string().min(1, 'A data da captação é obrigatória.'),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    exclusivity: z.enum(['exclusive', 'non_exclusive']),
    // Sem valor padrão: a comissão % é definida pela empresa por
    // captação (modelo §5.4). Vazio = ainda não combinada.
    commission_percent: z.coerce
      .number()
      .min(0, 'A comissão deve estar entre 0 e 100 %.')
      .max(100, 'A comissão deve estar entre 0 e 100 %.')
      .optional()
      .nullable(),
    terms: z.string().optional(),
  })
  .refine((v) => !v.start_date || !v.end_date || v.start_date <= v.end_date, {
    message: 'A data de fim da vigência não pode ser anterior à de início.',
    path: ['end_date'],
  });

export type CaptureFormValues = z.infer<typeof captureFormSchema>;
