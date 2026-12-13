import { z } from 'zod';

/**
 * Validação de vistorias (Etapa 8).
 *
 * Os campos numéricos não existem aqui: as datas são validadas como
 * texto ISO e os itens do checklist são validados um por um. Um item
 * precisa de ambiente, elemento e estado; a descrição é opcional.
 * A nota de comparação (comparison_note) só uma pessoa a escreve
 * e nunca é obrigatória.
 */

export const inspectionItemSchema = z.object({
  /** Id do item já salvo (ausente em itens novos do formulário). */
  id: z.string().uuid().optional(),
  room: z.string().trim().min(1, 'O ambiente é obrigatório.').max(100, 'O ambiente não pode ultrapassar 100 caracteres.'),
  element: z.string().trim().min(1, 'O elemento é obrigatório.').max(100, 'O elemento não pode ultrapassar 100 caracteres.'),
  condition: z.enum(['new', 'excellent', 'good', 'regular', 'damaged', 'missing']),
  description: z
    .string()
    .max(1000, 'A descrição não pode ultrapassar 1000 caracteres.')
    .optional()
    .nullable(),
  comparison_note: z
    .string()
    .max(1000, 'A nota de comparação não pode ultrapassar 1000 caracteres.')
    .optional()
    .nullable(),
  /** Caminhos de fotos já salvas (as novas são enviadas ao salvar). */
  photo_storage_paths: z.array(z.string()).optional(),
});

export type InspectionItemFormValues = z.infer<typeof inspectionItemSchema>;

export const inspectionSchema = z
  .object({
    property_id: z.string().uuid('Selecione o imóvel.'),
    rental_contract_id: z.string().uuid('Selecione a locação.').optional().nullable(),
    type: z.enum(['entry', 'exit', 'periodic']),
    inspector_id: z.string().uuid('Selecione o inspetor.').optional().nullable(),
    inspection_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'A data e hora da vistoria são obrigatórias.'),
    status: z.enum(['scheduled', 'in_progress', 'done', 'cancelled']),
    general_notes: z
      .string()
      .max(2000, 'As observações não podem ultrapassar 2000 caracteres.')
      .optional()
      .nullable(),
    items: z.array(inspectionItemSchema),
  })
  .refine(
    (values) => values.type !== 'entry' || values.items.length > 0,
    {
      message: 'Uma vistoria de entrada precisa de pelo menos um item no checklist.',
      path: ['items'],
    },
  )
  .refine(
    (values) => values.type !== 'exit' || values.items.length > 0,
    {
      message: 'Uma vistoria de saída precisa de pelo menos um item no checklist.',
      path: ['items'],
    },
  );

export type InspectionFormValues = z.infer<typeof inspectionSchema>;

/** Nome de quem confirma uma vistoria (uma parte por registro). */
export const confirmationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Digite o nome de quem confirma.')
    .max(200, 'O nome não pode ultrapassar 200 caracteres.'),
});

export type ConfirmationFormValues = z.infer<typeof confirmationSchema>;
