import { z } from 'zod';

/**
 * Validación de finanzas y administración (Etapa 12).
 *
 * Los campos numéricos se convierten con valueAsNumber al registrarlos
 * (sin .default() ni z.coerce, para que el tipo de entrada y el de
 * salida coincidan, como en alquileres/validation.ts y
 * reparaciones/validation.ts).
 *
 * Ningún campo financiero tiene valor por defecto inventado: las
 * categorías y las cuentas las define la empresa; el valor de cada
 * movimiento lo introduce quien lo registra. La plataforma NUNCA
 * simula un pago ni una transferencia: los movimientos son registros
 * manuales de dinero ya movido.
 */

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const monthPattern = /^\d{4}-\d{2}$/;

export const accountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la cuenta debe tener al menos 2 caracteres.')
    .max(100, 'El nombre no puede superar 100 caracteres.'),
  type: z.enum(['bank', 'cash', 'wallet', 'other']),
  bank_name: z
    .string()
    .trim()
    .max(100, 'El nombre del banco no puede superar 100 caracteres.')
    .optional()
    .nullable(),
  initial_balance: z
    .number()
    .nonnegative('El saldo inicial no puede ser negativo.'),
});

export type AccountFormValues = z.infer<typeof accountSchema>;

export const financialCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la categoría debe tener al menos 2 caracteres.')
    .max(100, 'El nombre no puede superar 100 caracteres.'),
  type: z.enum(['income', 'expense', 'transfer']),
  parent_id: z.string().uuid('Selecciona la categoría superior.').optional().nullable(),
});

export type FinancialCategoryFormValues = z.infer<typeof financialCategorySchema>;

export const financialTransactionSchema = z
  .object({
    account_id: z.string().uuid('Selecciona la cuenta.'),
    category_id: z.string().uuid('Selecciona la categoría.').optional().nullable(),
    transaction_type: z.enum(['receivable', 'payable', 'income', 'expense']),
    money_type: z.enum(['own', 'third_party']),
    description: z
      .string()
      .trim()
      .min(3, 'La descripción debe tener al menos 3 caracteres.')
      .max(500, 'La descripción no puede superar 500 caracteres.'),
    value: z.number().positive('El valor debe ser mayor que 0.'),
    due_date: z
      .string()
      .regex(datePattern, 'La fecha de vencimiento debe tener el formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    paid_at: z
      .string()
      .regex(datePattern, 'La fecha de pago debe tener el formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    status: z.enum(['pending', 'paid', 'partially_paid', 'overdue', 'cancelled']),
    contact_id: z.string().uuid('Selecciona la contraparte.').optional().nullable(),
  })
  .refine(
    (values) =>
      values.status !== 'paid' || values.paid_at,
    {
      message: 'Un movimiento pagado necesita su fecha de pago.',
      path: ['paid_at'],
    },
  );

export type FinancialTransactionFormValues = z.infer<typeof financialTransactionSchema>;

/** Filtro de período para los reportes (mes YYYY-MM o rango de fechas). */
export const reportPeriodSchema = z
  .object({
    start_date: z
      .string()
      .regex(datePattern, 'La fecha inicial debe tener el formato AAAA-MM-DD.'),
    end_date: z
      .string()
      .regex(datePattern, 'La fecha final debe tener el formato AAAA-MM-DD.'),
  })
  .refine((values) => values.start_date <= values.end_date, {
    message: 'La fecha final no puede ser anterior a la fecha inicial.',
    path: ['end_date'],
  });

export type ReportPeriodFormValues = z.infer<typeof reportPeriodSchema>;

export const reportMonthSchema = z.object({
  reference_month: z
    .string()
    .regex(monthPattern, 'El mes debe tener el formato AAAA-MM.'),
});

export type ReportMonthFormValues = z.infer<typeof reportMonthSchema>;
