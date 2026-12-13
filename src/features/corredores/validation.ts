import { z } from 'zod';

/**
 * Validação da ficha de corretor (Etapa 5).
 *
 * O CRECI é obrigatório (um corretor sem CRECI não pode exercer) e o
 * estado do CRECI é o da empresa por padrão (MS). As
 * especialidades são as do modelo §11.1. Os documentos são apenas
 * metadados (tipo, nome do arquivo e caminho no Storage); o arquivo em
 * si não é enviado aqui.
 *
 * Nota de tipos: o esquema não usa .default() nem .transform() para que
 * o tipo de entrada e o de saída coincidam (React Hook Form valida
 * com o tipo de entrada). Os valores padrão vivem no
 * formulário e a normalização da UF (para maiúsculas) vive no
 * serviço.
 */

export const brokerDocumentSchema = z.object({
  document_type: z.enum(['creci_card', 'diploma', 'rg', 'cpf', 'other']),
  file_name: z.string().min(1, 'O nome do arquivo é obrigatório.'),
  storage_path: z.string().min(1, 'O caminho no Storage é obrigatório.'),
  verified_at: z.string().optional().nullable(),
});

export const brokerSchema = z.object({
  user_id: z.string().uuid('Selecione o usuário vinculado ao corretor.'),
  creci: z
    .string()
    .trim()
    .min(1, 'O número do CRECI é obrigatório.')
    .max(20, 'O CRECI não pode passar de 20 caracteres.'),
  creci_state: z
    .string()
    .trim()
    .length(2, 'A UF do CRECI tem 2 letras (ex.: MS).'),
  specialties: z
    .array(z.enum(['sale', 'rent', 'appraisal', 'rural', 'commercial']))
    .optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
  hired_at: z.string().optional().nullable(),
  documents: z.array(brokerDocumentSchema).optional(),
});

export type BrokerFormValues = z.infer<typeof brokerSchema>;
