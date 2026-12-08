import { z } from 'zod';

/**
 * Validación de la ficha de corredor (Etapa 5).
 *
 * El CRECI es obligatorio (un corredor sin CRECI no puede ejercer) y el
 * estado del CRECI es el de la empresa por defecto (MS). Las
 * especialidades son las del modelo §11.1. Los documentos son solo
 * metadatos (tipo, nombre de archivo y ruta en Storage); el archivo en
 * sí no se sube aquí.
 *
 * Nota de tipos: el esquema no usa .default() ni .transform() para que
 * el tipo de entrada y el de salida coincidan (React Hook Form valida
 * con el tipo de entrada). Los valores por defecto viven en el
 * formulario y la normalización de la UF (a mayúsculas) vive en el
 * servicio.
 */

export const brokerDocumentSchema = z.object({
  document_type: z.enum(['creci_card', 'diploma', 'rg', 'cpf', 'other']),
  file_name: z.string().min(1, 'El nombre del archivo es obligatorio.'),
  storage_path: z.string().min(1, 'La ruta en Storage es obligatoria.'),
  verified_at: z.string().optional().nullable(),
});

export const brokerSchema = z.object({
  user_id: z.string().uuid('Selecciona el usuario vinculado al corredor.'),
  creci: z
    .string()
    .trim()
    .min(1, 'El número de CRECI es obligatorio.')
    .max(20, 'El CRECI no puede superar 20 caracteres.'),
  creci_state: z
    .string()
    .trim()
    .length(2, 'La UF del CRECI tiene 2 letras (p. ej. MS).'),
  specialties: z
    .array(z.enum(['sale', 'rent', 'appraisal', 'rural', 'commercial']))
    .optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
  hired_at: z.string().optional().nullable(),
  documents: z.array(brokerDocumentSchema).optional(),
});

export type BrokerFormValues = z.infer<typeof brokerSchema>;
