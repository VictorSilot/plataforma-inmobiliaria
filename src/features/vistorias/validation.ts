import { z } from 'zod';

/**
 * Validación de vistorias (Etapa 8).
 *
 * Los campos numéricos no existen aquí: las fechas se validan como
 * texto ISO y los ítems del checklist se validan uno por uno. Un ítem
 * necesita ambiente, elemento y estado; la descripción es opcional.
 * La nota de comparación (comparison_note) solo la escribe una persona
 * y nunca es obligatoria.
 */

export const inspectionItemSchema = z.object({
  /** Id del ítem ya guardado (ausente en ítems nuevos del formulario). */
  id: z.string().uuid().optional(),
  room: z.string().trim().min(1, 'El ambiente es obligatorio.').max(100, 'El ambiente no puede superar 100 caracteres.'),
  element: z.string().trim().min(1, 'El elemento es obligatorio.').max(100, 'El elemento no puede superar 100 caracteres.'),
  condition: z.enum(['new', 'excellent', 'good', 'regular', 'damaged', 'missing']),
  description: z
    .string()
    .max(1000, 'La descripción no puede superar 1000 caracteres.')
    .optional()
    .nullable(),
  comparison_note: z
    .string()
    .max(1000, 'La nota de comparación no puede superar 1000 caracteres.')
    .optional()
    .nullable(),
  /** Rutas de fotos ya guardadas (las nuevas se suben al guardar). */
  photo_storage_paths: z.array(z.string()).optional(),
});

export type InspectionItemFormValues = z.infer<typeof inspectionItemSchema>;

export const inspectionSchema = z
  .object({
    property_id: z.string().uuid('Selecciona el inmueble.'),
    rental_contract_id: z.string().uuid('Selecciona el alquiler.').optional().nullable(),
    type: z.enum(['entry', 'exit', 'periodic']),
    inspector_id: z.string().uuid('Selecciona el inspector.').optional().nullable(),
    inspection_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'La fecha y hora de la vistoria son obligatorias.'),
    status: z.enum(['scheduled', 'in_progress', 'done', 'cancelled']),
    general_notes: z
      .string()
      .max(2000, 'Las observaciones no pueden superar 2000 caracteres.')
      .optional()
      .nullable(),
    items: z.array(inspectionItemSchema),
  })
  .refine(
    (values) => values.type !== 'entry' || values.items.length > 0,
    {
      message: 'Una vistoria de entrada necesita al menos un ítem en el checklist.',
      path: ['items'],
    },
  )
  .refine(
    (values) => values.type !== 'exit' || values.items.length > 0,
    {
      message: 'Una vistoria de salida necesita al menos un ítem en el checklist.',
      path: ['items'],
    },
  );

export type InspectionFormValues = z.infer<typeof inspectionSchema>;

/** Nombre de quien confirma una vistoria (una parte por registro). */
export const confirmationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Escribe el nombre de quien confirma.')
    .max(200, 'El nombre no puede superar 200 caracteres.'),
});

export type ConfirmationFormValues = z.infer<typeof confirmationSchema>;
