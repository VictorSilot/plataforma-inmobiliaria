import { z } from 'zod';

/**
 * Validação de reparações, investimentos e reembolsos (Etapa 9).
 *
 * Os campos numéricos são convertidos com valueAsNumber ao registrá-los
 * (sem .default() nem z.coerce, para que o tipo de entrada e o de
 * saída coincidam, como em alquileres/validation.ts).
 *
 * Nenhum campo financeiro tem valor padrão inventado: o valor
 * estimado é opcional e o valor aprovado é definido por quem aprova o
 * gasto. Um reembolso nunca pode ultrapassar o saldo pendente: essa
 * regra é validada no serviço (services/payments.ts) contra o
 * acordo salvo, além do CHECK da base.
 */

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export const repairProjectSchema = z
  .object({
    property_id: z.string().uuid('Selecione o imóvel.'),
    owner_id: z.string().uuid('Selecione o proprietário.').optional().nullable(),
    rental_contract_id: z.string().uuid('Selecione a locação.').optional().nullable(),
    title: z
      .string()
      .trim()
      .min(3, 'O título deve ter pelo menos 3 caracteres.')
      .max(200, 'O título não pode ultrapassar 200 caracteres.'),
    description: z
      .string()
      .max(2000, 'A descrição não pode ultrapassar 2000 caracteres.')
      .optional()
      .nullable(),
    kind: z.enum(['repair', 'investment']),
    estimated_value: z
      .number()
      .positive('O valor estimado deve ser maior que 0.')
      .optional()
      .nullable(),
    start_date: z
      .string()
      .regex(datePattern, 'A data de início deve ter o formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    end_date: z
      .string()
      .regex(datePattern, 'A data de término deve ter o formato AAAA-MM-DD.')
      .optional()
      .nullable(),
  })
  .refine(
    (values) => !values.start_date || !values.end_date || values.start_date <= values.end_date,
    { message: 'A data de término não pode ser anterior à data de início.', path: ['end_date'] },
  );

export type RepairProjectFormValues = z.infer<typeof repairProjectSchema>;

export const repairItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(3, 'A descrição deve ter pelo menos 3 caracteres.')
    .max(500, 'A descrição não pode ultrapassar 500 caracteres.'),
  quantity: z.number().positive('A quantidade deve ser maior que 0.'),
  unit_value: z
    .number()
    .nonnegative('O valor unitário não pode ser negativo.')
    .optional()
    .nullable(),
  supplier_id: z.string().uuid('Selecione o fornecedor.').optional().nullable(),
});

export type RepairItemFormValues = z.infer<typeof repairItemSchema>;

export const repairQuoteSchema = z.object({
  supplier_id: z.string().uuid('Selecione o fornecedor.').optional().nullable(),
  value: z.number().positive('O valor do orçamento deve ser maior que 0.'),
  valid_until: z
    .string()
    .regex(datePattern, 'A data de validade deve ter o formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  notes: z.string().max(1000, 'As notas não podem ultrapassar 1000 caracteres.').optional().nullable(),
});

export type RepairQuoteFormValues = z.infer<typeof repairQuoteSchema>;

export const repairPaymentSchema = z.object({
  paid_at: z
    .string()
    .min(1, 'A data de pagamento é obrigatória.')
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de pagamento deve ter o formato AAAA-MM-DD.'),
  value: z.number().positive('O valor do pagamento deve ser maior que 0.'),
  payment_method: z
    .enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other'])
    .optional()
    .nullable(),
});

export type RepairPaymentFormValues = z.infer<typeof repairPaymentSchema>;

/** Aprovar o gasto: o valor aprovado é definido por quem aprova. */
export const repairApprovalSchema = z.object({
  approved_value: z.number().positive('O valor aprovado deve ser maior que 0.'),
});

export type RepairApprovalFormValues = z.infer<typeof repairApprovalSchema>;

export const reimbursementAgreementSchema = z.object({
  rental_contract_id: z.string().uuid('Selecione a locação.').optional().nullable(),
  recipient_id: z.string().uuid('Selecione quem recebe o reembolso.'),
  invested_value: z.number().positive('O valor a reembolsar deve ser maior que 0.'),
  expected_recovery_date: z
    .string()
    .regex(datePattern, 'A data prevista deve ter o formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  terms: z
    .string()
    .max(2000, 'As condições não podem ultrapassar 2000 caracteres.')
    .optional()
    .nullable(),
});

export type ReimbursementAgreementFormValues = z.infer<typeof reimbursementAgreementSchema>;

/** Registrar um reembolso parcial de um acordo existente. */
export const reimbursementSchema = z.object({
  amount: z.number().positive('O valor do reembolso deve ser maior que 0.'),
});

export type ReimbursementFormValues = z.infer<typeof reimbursementSchema>;
