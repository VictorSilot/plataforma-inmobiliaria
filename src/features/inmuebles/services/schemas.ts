import { z } from 'zod';
import { PROPERTY_FEATURE_LABELS } from '../types';

/** Validación del formulario de inmueble (React Hook Form + Zod). */
export const propertyFormSchema = z.object({
    code: z.string().max(20, 'El código tiene como máximo 20 caracteres.').optional(),
    title: z.string().trim().min(3, 'El título es obligatorio (mínimo 3 caracteres).'),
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
    address_state: z.string().max(2, 'La UF tiene 2 letras.').optional(),
    address_zip_code: z.string().optional(),
    registration_number: z.string().optional(),
    iptu_number: z.string().optional(),
    iptu_value: z.coerce.number().nonnegative('El valor debe ser 0 o mayor.').optional().nullable(),
    total_area_m2: z.coerce.number().positive('El área debe ser mayor que 0.').optional().nullable(),
    built_area_m2: z.coerce.number().positive('El área debe ser mayor que 0.').optional().nullable(),
    bedrooms: z.coerce.number().int().min(0).optional(),
    suites: z.coerce.number().int().min(0).optional(),
    bathrooms: z.coerce.number().int().min(0).optional(),
    garages: z.coerce.number().int().min(0).optional(),
    features: z.object(
      Object.fromEntries(
        Object.keys(PROPERTY_FEATURE_LABELS).map((key) => [key, z.boolean().optional()]),
      ) as Record<keyof typeof PROPERTY_FEATURE_LABELS, z.ZodOptional<z.ZodBoolean>>,
    ),
    sale_price: z.coerce.number().nonnegative('El valor debe ser 0 o mayor.').optional().nullable(),
    rent_price: z.coerce.number().nonnegative('El valor debe ser 0 o mayor.').optional().nullable(),
    condo_fee: z.coerce.number().nonnegative('El valor debe ser 0 o mayor.').optional().nullable(),
    acepta_permuta: z.boolean().optional(),
    acepta_financiacion: z.boolean().optional(),
    entrada_minima: z.coerce.number().nonnegative().optional().nullable(),
  });
  // Nota: el precio de venta se exige antes de publicar (validación en
  // app, modelo §5.1), pero la captación en curso se puede guardar sin
  // precio. La regla de publicación se aplica en la Etapa 13 (portal).

export type PropertyFormValues = z.infer<typeof propertyFormSchema>;

/** Validación del formulario de captación. */
export const captureFormSchema = z
  .object({
    property_id: z.string().min(1, 'Selecciona el inmueble.'),
    broker_id: z.string().min(1, 'Selecciona el corredor captador.'),
    owner_id: z.string().min(1, 'Selecciona el propietario que autoriza.'),
    capture_date: z.string().min(1, 'La fecha de captación es obligatoria.'),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    exclusivity: z.enum(['exclusive', 'non_exclusive']),
    // Sin valor por defecto: la comisión % la define la empresa por
    // captación (modelo §5.4). Vacío = no pactada todavía.
    commission_percent: z.coerce
      .number()
      .min(0, 'La comisión debe estar entre 0 y 100 %.')
      .max(100, 'La comisión debe estar entre 0 y 100 %.')
      .optional()
      .nullable(),
    terms: z.string().optional(),
  })
  .refine((v) => !v.start_date || !v.end_date || v.start_date <= v.end_date, {
    message: 'La fecha de fin de vigencia no puede ser anterior a la de inicio.',
    path: ['end_date'],
  });

export type CaptureFormValues = z.infer<typeof captureFormSchema>;
