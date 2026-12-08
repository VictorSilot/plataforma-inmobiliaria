import { z } from 'zod';

/**
 * Validación de formularios del módulo de contratos (Etapa 6).
 *
 * La validación cubre la estructura (nombres, categorías, marcadores);
 * el CONTENIDO legal del cuerpo de la plantilla lo aporta Victor o su
 * asesor jurídico y la plataforma no lo valida ni lo redacta.
 */

export const templateFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, 'La clave no puede estar vacía.')
    .regex(/^[a-z][a-z0-9_]*$/, 'Usa solo minúsculas, números y guion bajo, empezando por una letra.'),
  label: z.string().trim().min(1, 'La etiqueta no puede estar vacía.'),
  type: z.enum(['text', 'number', 'date', 'money']),
  required: z.boolean(),
});

export const templateFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Introduce el nombre de la plantilla.'),
    category: z.enum(['sale', 'rent', 'administration', 'capture', 'service', 'other']),
    language: z.enum(['es', 'pt']),
    body: z.string().min(1, 'El cuerpo de la plantilla no puede estar vacío.'),
    fields_schema: z.array(templateFieldSchema),
  })
  .refine(
    (values) => {
      const keys = values.fields_schema.map((field) => field.key);
      return new Set(keys).size === keys.length;
    },
    { message: 'Las claves de los campos no pueden repetirse.', path: ['fields_schema'] },
  );

export type TemplateForm = z.infer<typeof templateFormSchema>;

/** Título del contrato en el generador paso a paso. */
export const contractWizardTitleSchema = z.object({
  title: z.string().trim().min(2, 'Introduce el título del contrato.'),
});

export type ContractWizardTitle = z.infer<typeof contractWizardTitleSchema>;
