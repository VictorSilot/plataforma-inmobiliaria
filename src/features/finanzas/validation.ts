import { z } from 'zod';

/**
 * Validação de finanças e administração (Etapa 12).
 *
 * Os campos numéricos se convertem com valueAsNumber ao registrá-los
 * (sem .default() nem z.coerce, para que o tipo de entrada e o de
 * saída coincidam, como em alquileres/validation.ts y
 * reparaciones/validation.ts).
 *
 * Nenhum campo financeiro tem valor padrão inventado: as
 * categorias e as contas são definidas pela empresa; o valor de cada
 * movimentação o informa quem o registra. A plataforma NUNCA
 * simula um pagamento nem uma transferência: as movimentações são registros
 * manuais de dinheiro já movimentado.
 */

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const monthPattern = /^\d{4}-\d{2}$/;

export const accountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome da conta deve ter pelo menos 2 caracteres.')
    .max(100, 'O nome não pode ultrapassar 100 caracteres.'),
  type: z.enum(['bank', 'cash', 'wallet', 'other']),
  bank_name: z
    .string()
    .trim()
    .max(100, 'O nome do banco não pode ultrapassar 100 caracteres.')
    .optional()
    .nullable(),
  initial_balance: z
    .number()
    .nonnegative('O saldo inicial não pode ser negativo.'),
});

export type AccountFormValues = z.infer<typeof accountSchema>;

export const financialCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome da categoria deve ter pelo menos 2 caracteres.')
    .max(100, 'O nome não pode ultrapassar 100 caracteres.'),
  type: z.enum(['income', 'expense', 'transfer']),
  parent_id: z.string().uuid('Selecione a categoria superior.').optional().nullable(),
});

export type FinancialCategoryFormValues = z.infer<typeof financialCategorySchema>;

export const financialTransactionSchema = z
  .object({
    account_id: z.string().uuid('Selecione a conta.'),
    category_id: z.string().uuid('Selecione a categoria.').optional().nullable(),
    transaction_type: z.enum(['receivable', 'payable', 'income', 'expense']),
    money_type: z.enum(['own', 'third_party']),
    description: z
      .string()
      .trim()
      .min(3, 'A descrição deve ter pelo menos 3 caracteres.')
      .max(500, 'A descrição não pode ultrapassar 500 caracteres.'),
    value: z.number().positive('O valor deve ser maior que 0.'),
    due_date: z
      .string()
      .regex(datePattern, 'A data de vencimento deve estar no formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    paid_at: z
      .string()
      .regex(datePattern, 'A data de pagamento deve estar no formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    status: z.enum(['pending', 'paid', 'partially_paid', 'overdue', 'cancelled']),
    contact_id: z.string().uuid('Selecione a contraparte.').optional().nullable(),
  })
  .refine(
    (values) =>
      values.status !== 'paid' || values.paid_at,
    {
      message: 'Uma movimentação paga precisa da data de pagamento.',
      path: ['paid_at'],
    },
  );

export type FinancialTransactionFormValues = z.infer<typeof financialTransactionSchema>;

/** Filtro de período para os relatórios (mês YYYY-MM ou intervalo de datas). */
export const reportPeriodSchema = z
  .object({
    start_date: z
      .string()
      .regex(datePattern, 'A data inicial deve estar no formato AAAA-MM-DD.'),
    end_date: z
      .string()
      .regex(datePattern, 'A data final deve estar no formato AAAA-MM-DD.'),
  })
  .refine((values) => values.start_date <= values.end_date, {
    message: 'A data final não pode ser anterior à data inicial.',
    path: ['end_date'],
  });

export type ReportPeriodFormValues = z.infer<typeof reportPeriodSchema>;

export const reportMonthSchema = z.object({
  reference_month: z
    .string()
    .regex(monthPattern, 'O mês deve estar no formato AAAA-MM.'),
});

export type ReportMonthFormValues = z.infer<typeof reportMonthSchema>;
