import { z } from 'zod';

/**
 * Validação de locações (Etapa 7).
 *
 * Os campos numéricos são convertidos com valueAsNumber / setValueAs ao
 * registrá-los (sem .default() nem z.coerce, para que o tipo de entrada
 * e o de saída coincidam, como em visitas/validation.ts).
 *
 * Nenhum campo financeiro tem valor padrão: a comissão de
 * administração, a multa e os juros são opcionais e ficam em
 * branco se a empresa não os definir. Um contrato sem multa nem juros
 * NÃO tem regra de mora (a interface diz isso e nada é calculado).
 */

export const rentalContractSchema = z
  .object({
    property_id: z.string().uuid('Selecione o imóvel.'),
    owner_id: z.string().uuid('Selecione o proprietário.'),
    tenant_id: z.string().uuid('Selecione o locatário.'),
    broker_id: z.string().uuid('Selecione o corretor.').optional().nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de início é obrigatória.'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de término é obrigatória.'),
    monthly_value: z
      .number()
      .positive('O valor mensal deve ser maior que 0.'),
    due_day: z
      .number()
      .int('O dia de vencimento deve ser um número inteiro.')
      .min(1, 'O dia de vencimento deve estar entre 1 e 31.')
      .max(31, 'O dia de vencimento deve estar entre 1 e 31.'),
    guarantee_type: z.enum(['deposit', 'guarantor', 'insurance', 'bank_guarantee', 'none']),
    guarantee_details: z
      .string()
      .max(1000, 'Os detalhes da garantia não podem superar 1000 caracteres.')
      .optional()
      .nullable(),
    admin_commission_percent: z
      .number()
      .min(0, 'A comissão não pode ser negativa.')
      .max(100, 'A comissão não pode superar 100 %.')
      .optional()
      .nullable(),
    adjustment_index: z
      .string()
      .max(50, 'O índice de reajuste não pode superar 50 caracteres.')
      .optional()
      .nullable(),
    adjustment_period_months: z
      .number()
      .int('A periodicidade deve ser um número inteiro de meses.')
      .positive('A periodicidade deve ser maior que 0.')
      .optional()
      .nullable(),
    fine_percent: z
      .number()
      .min(0, 'A multa não pode ser negativa.')
      .max(100, 'A multa não pode superar 100 %.')
      .optional()
      .nullable(),
    interest_percent_monthly: z
      .number()
      .min(0, 'Os juros não podem ser negativos.')
      .max(100, 'Os juros não podem superar 100 %.')
      .optional()
      .nullable(),
    status: z.enum(['draft', 'active', 'expired', 'terminated', 'cancelled', 'under_renewal']),
  })
  .refine((values) => values.start_date < values.end_date, {
    message: 'A data de término deve ser posterior à data de início.',
    path: ['end_date'],
  });

export type RentalContractFormValues = z.infer<typeof rentalContractSchema>;

export const rentChargeSchema = z.object({
  reference_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'O mês de referência deve ter o formato AAAA-MM.'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de vencimento é obrigatória.'),
  expected_value: z.number().positive('O valor esperado deve ser maior que 0.'),
  correction_value: z.number().min(0, 'A correção não pode ser negativa.').optional().nullable(),
  discount_value: z.number().min(0, 'O desconto não pode ser negativo.').optional().nullable(),
});

export type RentChargeFormValues = z.infer<typeof rentChargeSchema>;

export const paymentSchema = z.object({
  rent_charge_id: z.string().uuid('Selecione a cobrança a pagar.'),
  value: z.number().positive('O valor do pagamento deve ser maior que 0.'),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de pagamento é obrigatória.'),
  payment_method: z.enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other']).optional().nullable(),
  reference: z
    .string()
    .max(500, 'A referência não pode superar 500 caracteres.')
    .optional()
    .nullable(),
  /** Desconto autorizado a aplicar a esta cobrança (não é o valor do pagamento). */
  discount_value: z.number().min(0, 'O desconto não pode ser negativo.').optional().nullable(),
  /** O usuário confirma que revisou o aviso de possível duplicidade. */
  duplicate_confirmed: z.boolean(),
});

export type PaymentFormValues = z.infer<typeof paymentSchema>;

/** Correção de um pagamento com rastreabilidade: o motivo é obrigatório. */
export const paymentCorrectionSchema = z.object({
  value: z.number().positive('O valor corrigido deve ser maior que 0.'),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data de pagamento é obrigatória.'),
  payment_method: z.enum(['pix', 'bank_transfer', 'boleto', 'cash', 'card', 'other']).optional().nullable(),
  reference: z.string().max(500, 'A referência não pode superar 500 caracteres.').optional().nullable(),
  reason: z
    .string()
    .trim()
    .min(1, 'Informe o motivo da correção (fica registrado).')
    .max(1000, 'O motivo não pode superar 1000 caracteres.'),
});

export type PaymentCorrectionFormValues = z.infer<typeof paymentCorrectionSchema>;

export const settlementSchema = z.object({
  rental_contract_id: z.string().uuid('Selecione a locação.'),
  reference_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'O mês de referência deve ter o formato AAAA-MM.'),
  tenant_paid_value: z.number().min(0, 'O valor pago pelo locatário não pode ser negativo.'),
  /** % de comissão de administração aplicado (null = sem regra configurada). */
  commission_percent: z
    .number()
    .min(0, 'A comissão não pode ser negativa.')
    .max(100, 'A comissão não pode superar 100 %.')
    .optional()
    .nullable(),
  expenses_value: z.number().min(0, 'As despesas não podem ser negativas.'),
});

export type SettlementFormValues = z.infer<typeof settlementSchema>;

export const commissionRuleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'O nome da regra é obrigatório.')
    .max(120, 'O nome não pode superar 120 caracteres.'),
  type: z.enum(['sale', 'rent', 'capture', 'administration', 'referral']),
  /** Sem valor padrão: a empresa deve definir a porcentagem explicitamente. */
  percent: z
    .number()
    .min(0, 'A porcentagem não pode ser negativa.')
    .max(100, 'A porcentagem não pode superar 100 %.'),
  min_value: z.number().min(0, 'O piso não pode ser negativo.').optional().nullable(),
  max_value: z.number().min(0, 'O teto não pode ser negativo.').optional().nullable(),
  is_active: z.boolean(),
});

export type CommissionRuleFormValues = z.infer<typeof commissionRuleSchema>;

export const commissionSchema = z.object({
  broker_id: z.string().uuid('Selecione o corretor.'),
  commission_rule_id: z.string().uuid('Selecione a regra de comissão.'),
  source_type: z.enum(['sale', 'rent', 'capture', 'administration', 'referral']),
  source_id: z.string().uuid('Selecione a origem (locação, venda ou captação).'),
  base_value: z.number().positive('A base de cálculo deve ser maior que 0.'),
});

export type CommissionFormValues = z.infer<typeof commissionSchema>;
