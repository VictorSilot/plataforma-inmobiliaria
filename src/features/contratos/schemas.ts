import { z } from 'zod';

/**
 * Validação de formulários do módulo de contratos (Etapa 6).
 *
 * A validação cobre a estrutura (nomes, categorias, marcadores);
 * o CONTEÚDO legal do corpo do modelo é fornecido por Victor ou seu
 * assessor jurídico, e a plataforma não o valida nem o redige.
 */

export const templateFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, 'A chave não pode estar vazia.')
    .regex(/^[a-z][a-z0-9_]*$/, 'Use apenas letras minúsculas, números e sublinhado, começando por uma letra.'),
  label: z.string().trim().min(1, 'O rótulo não pode estar vazio.'),
  type: z.enum(['text', 'number', 'date', 'money']),
  required: z.boolean(),
});

export const templateFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome do modelo.'),
    category: z.enum(['sale', 'rent', 'administration', 'capture', 'service', 'other']),
    language: z.enum(['es', 'pt']),
    body: z.string().min(1, 'O corpo do modelo não pode estar vazio.'),
    fields_schema: z.array(templateFieldSchema),
  })
  .refine(
    (values) => {
      const keys = values.fields_schema.map((field) => field.key);
      return new Set(keys).size === keys.length;
    },
    { message: 'As chaves dos campos não podem se repetir.', path: ['fields_schema'] },
  );

export type TemplateForm = z.infer<typeof templateFormSchema>;

/** Título do contrato no gerador passo a passo. */
export const contractWizardTitleSchema = z.object({
  title: z.string().trim().min(2, 'Informe o título do contrato.'),
});

export type ContractWizardTitle = z.infer<typeof contractWizardTitleSchema>;
