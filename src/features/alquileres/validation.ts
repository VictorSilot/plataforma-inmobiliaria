import { z } from 'zod';

/**
 * Validación de alquileres (Etapa 7).
 *
 * Los campos numéricos se convierten con valueAsNumber / setValueAs al
 * registrarlos (sin .default() ni z.coerce, para que el tipo de entrada
 * y el de salida coincidan, como en visitas/validation.ts).
 *
 * Ningún campo financiero tiene valor por defecto: la comisión de
 * administración, la multa y el interés son opcionales y quedan en
 * blanco si la empresa no los define. Un contrato sin multa ni interés
 * NO tiene regla de mora (la interfaz lo dice y no se calcula nada).
 */

export const rentalContractSchema = z
  .object({
    property_id: z.string().uuid('Selecciona el inmueble.'),
    owner_id: z.string().uuid('Selecciona el propietario.'),
    tenant_id: z.string().uuid('Selecciona el inquilino.'),
    broker_id: z.string().uuid('Selecciona el corredor.').optional().nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de inicio es obligatoria.'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de fin es obligatoria.'),
    monthly_value: z
      .number()
      .positive('El valor mensual debe ser mayor que 0.'),
    due_day: z
      .number()
      .int('El día de vencimiento debe ser un número entero.')
      .min(1, 'El día de vencimiento debe estar entre 1 y 31.')
      .max(31, 'El día de vencimiento debe estar entre 1 y 31.'),
    guarantee_type: z.enum(['deposit', 'guarantor', 'insurance', 'bank_guarantee', 'none']),
    guarantee_details: z
      .string()
      .max(1000, 'Los detalles de la garantía no pueden superar 1000 caracteres.')
      .optional()
      .nullable(),
    admin_commission_percent: z
      .number()
      .min(0, 'La comisión no puede ser negativa.')
      .max(100, 'La comisión no puede superar 100 %.')
      .optional()
      .nullable(),
    adjustment_index: z
      .string()
      .max(50, 'El índice de reajuste no puede superar 50 caracteres.')
      .optional()
      .nullable(),
    adjustment_period_months: z
      .number()
      .int('La periodicidad debe ser un número entero de meses.')
      .positive('La periodicidad debe ser mayor que 0.')
      .optional()
      .nullable(),
    fine_percent: z
      .number()
      .min(0, 'La multa no puede ser negativa.')
      .max(100, 'La multa no puede superar 100 %.')
      .optional()
      .nullable(),
    interest_percent_monthly: z
      .number()
      .min(0, 'El interés no puede ser negativo.')
      .max(100, 'El interés no puede superar 100 %.')
      .optional()
      .nullable(),
    status: z.enum(['draft', 'active', 'expired', 'terminated', 'cancelled', 'under_renewal']),
  })
  .refine((values) => values.start_date < values.end_date, {
    message: 'La fecha de fin debe ser posterior a la fecha de inicio.',
    path: ['end_date'],
  });

export type RentalContractFormValues = z.infer<typeof rentalContractSchema>;

export const rentChargeSchema = z.object({
  reference_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'El mes de referencia debe tener formato AAAA-MM.'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de vencimiento es obligatoria.'),
  expected_value: z.number().positive('El valor esperado debe ser mayor que 0.'),
  correction_value: z.number().min(0, 'La corrección no puede ser negativa.').optional().nullable(),
  discount_value: z.number().min(0, 'El descuento no puede ser negativo.').optional().nullable(),
});

export type RentChargeFormValues = z.infer<typeof rentChargeSchema>;

export const paymentSchema = z.object({
  rent_charge_id: z.string().uuid('Selecciona el cargo a pagar.'),
  value: z.number().positive('El valor del pago debe ser mayor que 0.'),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de pago es obligatoria.'),
  payment_method: z.enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other']).optional().nullable(),
  reference: z
    .string()
    .max(500, 'La referencia no puede superar 500 caracteres.')
    .optional()
    .nullable(),
  /** Descuento autorizado a aplicar a este cargo (no es el valor del pago). */
  discount_value: z.number().min(0, 'El descuento no puede ser negativo.').optional().nullable(),
  /** El usuario confirma que revisó el aviso de posible duplicado. */
  duplicate_confirmed: z.boolean(),
});

export type PaymentFormValues = z.infer<typeof paymentSchema>;

/** Corrección de un pago con trazabilidad: el motivo es obligatorio. */
export const paymentCorrectionSchema = z.object({
  value: z.number().positive('El valor corregido debe ser mayor que 0.'),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de pago es obligatoria.'),
  payment_method: z.enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other']).optional().nullable(),
  reference: z.string().max(500, 'La referencia no puede superar 500 caracteres.').optional().nullable(),
  reason: z
    .string()
    .trim()
    .min(1, 'Indica el motivo de la corrección (queda registrado).')
    .max(1000, 'El motivo no puede superar 1000 caracteres.'),
});

export type PaymentCorrectionFormValues = z.infer<typeof paymentCorrectionSchema>;

export const settlementSchema = z.object({
  rental_contract_id: z.string().uuid('Selecciona el alquiler.'),
  reference_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'El mes de referencia debe tener formato AAAA-MM.'),
  tenant_paid_value: z.number().min(0, 'Lo pagado por el inquilino no puede ser negativo.'),
  /** % de comisión de administración aplicado (null = sin regla configurada). */
  commission_percent: z
    .number()
    .min(0, 'La comisión no puede ser negativa.')
    .max(100, 'La comisión no puede superar 100 %.')
    .optional()
    .nullable(),
  expenses_value: z.number().min(0, 'Los gastos no pueden ser negativos.'),
});

export type SettlementFormValues = z.infer<typeof settlementSchema>;

export const commissionRuleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la regla es obligatorio.')
    .max(120, 'El nombre no puede superar 120 caracteres.'),
  type: z.enum(['sale', 'rent', 'capture', 'administration', 'referral']),
  /** Sin valor por defecto: la empresa debe definir el porcentaje explícitamente. */
  percent: z
    .number()
    .min(0, 'El porcentaje no puede ser negativo.')
    .max(100, 'El porcentaje no puede superar 100 %.'),
  min_value: z.number().min(0, 'El piso no puede ser negativo.').optional().nullable(),
  max_value: z.number().min(0, 'El techo no puede ser negativo.').optional().nullable(),
  is_active: z.boolean(),
});

export type CommissionRuleFormValues = z.infer<typeof commissionRuleSchema>;

export const commissionSchema = z.object({
  broker_id: z.string().uuid('Selecciona el corredor.'),
  commission_rule_id: z.string().uuid('Selecciona la regla de comisión.'),
  source_type: z.enum(['sale', 'rent', 'capture', 'administration', 'referral']),
  source_id: z.string().uuid('Selecciona el origen (alquiler, venta o captación).'),
  base_value: z.number().positive('La base de cálculo debe ser mayor que 0.'),
});

export type CommissionFormValues = z.infer<typeof commissionSchema>;
