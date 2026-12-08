import { z } from 'zod';

/**
 * Validación de reparaciones, inversiones y reembolsos (Etapa 9).
 *
 * Los campos numéricos se convierten con valueAsNumber al registrarlos
 * (sin .default() ni z.coerce, para que el tipo de entrada y el de
 * salida coincidan, como en alquileres/validation.ts).
 *
 * Ningún campo financiero tiene valor por defecto inventado: el valor
 * estimado es opcional y el valor aprobado lo fija quien aprueba el
 * gasto. Un reembolso nunca puede superar el saldo pendiente: esa
 * regla se valida en el servicio (services/payments.ts) contra el
 * acuerdo guardado, además del CHECK de la base.
 */

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export const repairProjectSchema = z
  .object({
    property_id: z.string().uuid('Selecciona el inmueble.'),
    owner_id: z.string().uuid('Selecciona el propietario.').optional().nullable(),
    rental_contract_id: z.string().uuid('Selecciona el alquiler.').optional().nullable(),
    title: z
      .string()
      .trim()
      .min(3, 'El título debe tener al menos 3 caracteres.')
      .max(200, 'El título no puede superar 200 caracteres.'),
    description: z
      .string()
      .max(2000, 'La descripción no puede superar 2000 caracteres.')
      .optional()
      .nullable(),
    kind: z.enum(['repair', 'investment']),
    estimated_value: z
      .number()
      .positive('El valor estimado debe ser mayor que 0.')
      .optional()
      .nullable(),
    start_date: z
      .string()
      .regex(datePattern, 'La fecha de inicio debe tener el formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    end_date: z
      .string()
      .regex(datePattern, 'La fecha de fin debe tener el formato AAAA-MM-DD.')
      .optional()
      .nullable(),
  })
  .refine(
    (values) => !values.start_date || !values.end_date || values.start_date <= values.end_date,
    { message: 'La fecha de fin no puede ser anterior a la fecha de inicio.', path: ['end_date'] },
  );

export type RepairProjectFormValues = z.infer<typeof repairProjectSchema>;

export const repairItemSchema = z.object({
  description: z
    .string()
    .trim()
    .min(3, 'La descripción debe tener al menos 3 caracteres.')
    .max(500, 'La descripción no puede superar 500 caracteres.'),
  quantity: z.number().positive('La cantidad debe ser mayor que 0.'),
  unit_value: z
    .number()
    .nonnegative('El valor unitario no puede ser negativo.')
    .optional()
    .nullable(),
  supplier_id: z.string().uuid('Selecciona el proveedor.').optional().nullable(),
});

export type RepairItemFormValues = z.infer<typeof repairItemSchema>;

export const repairQuoteSchema = z.object({
  supplier_id: z.string().uuid('Selecciona el proveedor.').optional().nullable(),
  value: z.number().positive('El valor del presupuesto debe ser mayor que 0.'),
  valid_until: z
    .string()
    .regex(datePattern, 'La fecha de validez debe tener el formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  notes: z.string().max(1000, 'Las notas no pueden superar 1000 caracteres.').optional().nullable(),
});

export type RepairQuoteFormValues = z.infer<typeof repairQuoteSchema>;

export const repairPaymentSchema = z.object({
  paid_at: z
    .string()
    .min(1, 'La fecha de pago es obligatoria.')
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de pago debe tener el formato AAAA-MM-DD.'),
  value: z.number().positive('El valor del pago debe ser mayor que 0.'),
  payment_method: z
    .enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other'])
    .optional()
    .nullable(),
});

export type RepairPaymentFormValues = z.infer<typeof repairPaymentSchema>;

/** Aprobar el gasto: el monto aprobado lo fija quien aprueba. */
export const repairApprovalSchema = z.object({
  approved_value: z.number().positive('El valor aprobado debe ser mayor que 0.'),
});

export type RepairApprovalFormValues = z.infer<typeof repairApprovalSchema>;

export const reimbursementAgreementSchema = z.object({
  rental_contract_id: z.string().uuid('Selecciona el alquiler.').optional().nullable(),
  recipient_id: z.string().uuid('Selecciona quién recibe el reembolso.'),
  invested_value: z.number().positive('El valor a reembolsar debe ser mayor que 0.'),
  expected_recovery_date: z
    .string()
    .regex(datePattern, 'La fecha prevista debe tener el formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  terms: z
    .string()
    .max(2000, 'Las condiciones no pueden superar 2000 caracteres.')
    .optional()
    .nullable(),
});

export type ReimbursementAgreementFormValues = z.infer<typeof reimbursementAgreementSchema>;

/** Registrar un reembolso parcial contra un acuerdo existente. */
export const reimbursementSchema = z.object({
  amount: z.number().positive('El valor del reembolso debe ser mayor que 0.'),
});

export type ReimbursementFormValues = z.infer<typeof reimbursementSchema>;
