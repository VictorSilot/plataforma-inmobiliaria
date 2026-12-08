/**
 * Matemática de alquileres (Etapa 7) — funciones puras, sin Supabase.
 *
 * Reglas que se aplican aquí (y solo aquí):
 *
 * - Dinero con 2 decimales, redondeo "medio hacia arriba" (round half
 *   up). Nunca float sin redondear para exhibir o persistir.
 * - Mora SOLO desde los parámetros del propio contrato de alquiler
 *   (fine_percent e interest_percent_monthly). Si el contrato NO tiene
 *   ninguno de los dos, NO se calcula multa ni interés y
 *   `hasLateRule` es false: la interfaz debe decir "sin regla de mora
 *   configurada". NUNCA se inventa un porcentaje.
 *   - Multa: porcentaje único sobre el valor base, si hay atraso.
 *   - Interés: porcentaje mensual, prorrateado por días (días/30).
 * - Liquidación: neto = pagado por el inquilino − comisión − gastos.
 *   Si no hay porcentaje de comisión configurado, la comisión es 0 y
 *   se informa como "sin comisión configurada".
 * - Comisión de corredor: base × porcentaje de la regla configurada,
 *   con piso (min_value) y techo (max_value) si la regla los define.
 * - Duplicado de pago: mismo alquiler + mismo valor + misma fecha de
 *   pago (día). Es una advertencia, no un bloqueo: el usuario confirma.
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Días calendario entre dos fechas (b − a), ignorando la hora. */
export function daysBetween(a: Date, b: Date): number {
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export interface LateRule {
  /** Multa por atraso (%), o null si el contrato no la define. */
  finePercent: number | null;
  /** Interés moratorio mensual (%), o null si el contrato no lo define. */
  interestPercentMonthly: number | null;
}

export interface LateCharges {
  daysLate: number;
  fineValue: number;
  interestValue: number;
  /** false cuando el contrato no tiene ningún parámetro de mora. */
  hasLateRule: boolean;
}

/**
 * Multa e interés por atraso, SOLO si el contrato define la regla.
 * `paidAt` es la fecha efectiva del pago; si el pago es a tiempo (o
 * antes), días de atraso = 0 y no hay multa ni interés.
 */
export function computeLateCharges(
  baseValue: number,
  dueDate: string | Date,
  paidAt: string | Date,
  rule: LateRule,
): LateCharges {
  const hasLateRule = rule.finePercent !== null || rule.interestPercentMonthly !== null;
  const daysLate = Math.max(0, daysBetween(new Date(dueDate), new Date(paidAt)));
  if (!hasLateRule || daysLate === 0) {
    return { daysLate, fineValue: 0, interestValue: 0, hasLateRule };
  }
  const fineValue = rule.finePercent !== null ? roundMoney((baseValue * rule.finePercent) / 100) : 0;
  const interestValue =
    rule.interestPercentMonthly !== null
      ? roundMoney((baseValue * rule.interestPercentMonthly * daysLate) / 100 / 30)
      : 0;
  return { daysLate, fineValue, interestValue, hasLateRule };
}

export interface ChargeAmounts {
  expectedValue: number;
  fineValue: number;
  interestValue: number;
  correctionValue: number;
  discountValue: number;
  paidValue: number;
}

/** Total a pagar por un cargo: esperado + multa + interés + corrección − descuento. */
export function computeChargeTotalDue(charge: ChargeAmounts): number {
  return roundMoney(
    charge.expectedValue +
      charge.fineValue +
      charge.interestValue +
      charge.correctionValue -
      charge.discountValue,
  );
}

/** Saldo pendiente de un cargo: total a pagar − pagado (nunca negativo en exhibición). */
export function computeChargePending(charge: ChargeAmounts): number {
  return Math.max(0, roundMoney(computeChargeTotalDue(charge) - charge.paidValue));
}

export type ChargeStatusInput = {
  status: string;
  dueDate: string;
  paidValue: number;
  expectedValue: number;
  fineValue: number;
  interestValue: number;
  correctionValue: number;
  discountValue: number;
};

/**
 * Estado de exhibición de un cargo en el calendario de vencimientos.
 * - paid: el cargo está pagado (o el saldo pendiente es 0).
 * - partial: pagado en parte.
 * - cancelled: cancelado.
 * - overdue: vencido sin pagar (o vencido con pago parcial).
 * - due_soon: pendiente y con vencimiento en el mes del calendario.
 * `today` se inyecta para poder probar la función con fechas fijas.
 */
export function chargeDisplayStatus(
  charge: ChargeStatusInput,
  today: Date = new Date(),
): 'paid' | 'due_soon' | 'overdue' | 'partial' | 'cancelled' {
  if (charge.status === 'cancelled') return 'cancelled';
  const pending = computeChargePending({
    expectedValue: charge.expectedValue,
    fineValue: charge.fineValue,
    interestValue: charge.interestValue,
    correctionValue: charge.correctionValue,
    discountValue: charge.discountValue,
    paidValue: charge.paidValue,
  });
  if (pending <= 0) return 'paid';
  const isPastDue = daysBetween(new Date(charge.dueDate), today) > 0;
  if (charge.paidValue > 0) return isPastDue ? 'overdue' : 'partial';
  return isPastDue ? 'overdue' : 'due_soon';
}

export interface SettlementInput {
  /** Total pagado por el inquilino en el mes de la liquidación. */
  tenantPaidValue: number;
  /** % de comisión de administración, o null si no hay regla configurada. */
  commissionPercent: number | null;
  /** Gastos autorizados a descontar. */
  expensesValue: number;
}

export interface SettlementResult {
  tenantPaidValue: number;
  commissionValue: number;
  expensesValue: number;
  netValue: number;
  /** false cuando no hay porcentaje de comisión configurado. */
  hasCommissionRule: boolean;
}

/**
 * Liquidación al propietario: neto = pagado − comisión − gastos.
 * Sin porcentaje de comisión configurado, la comisión es 0.
 */
export function computeSettlement(input: SettlementInput): SettlementResult {
  const hasCommissionRule = input.commissionPercent !== null;
  const commissionValue = hasCommissionRule
    ? roundMoney((input.tenantPaidValue * (input.commissionPercent as number)) / 100)
    : 0;
  const netValue = roundMoney(input.tenantPaidValue - commissionValue - input.expensesValue);
  return {
    tenantPaidValue: roundMoney(input.tenantPaidValue),
    commissionValue,
    expensesValue: roundMoney(input.expensesValue),
    netValue,
    hasCommissionRule,
  };
}

export interface CommissionRuleInput {
  percent: number;
  minValue: number | null;
  maxValue: number | null;
}

/**
 * Comisión de un corredor según la regla configurada: base × %.
 * El piso (min_value) y el techo (max_value) de la regla, si existen,
 * limitan el resultado.
 */
export function computeCommission(baseValue: number, rule: CommissionRuleInput): number {
  let value = roundMoney((baseValue * rule.percent) / 100);
  if (rule.minValue !== null) value = Math.max(value, rule.minValue);
  if (rule.maxValue !== null) value = Math.min(value, rule.maxValue);
  return roundMoney(value);
}

export interface PaymentCandidate {
  rentalContractId: string;
  /** Valor del pago. */
  value: number;
  /** Fecha efectiva del pago (yyyy-MM-dd o ISO). */
  paidDate: string;
}

export interface ExistingPayment {
  rental_contract_id: string;
  value: number;
  paid_at: string;
}

/**
 * Detección de pago duplicado: mismo alquiler + mismo valor + misma
 * fecha de pago (día). Devuelve true si ya existe un pago igual: la
 * interfaz debe avisar y pedir confirmación, no bloquear en silencio.
 */
export function isDuplicatePayment(
  existing: ExistingPayment[],
  candidate: PaymentCandidate,
): boolean {
  const candidateDay = candidate.paidDate.slice(0, 10);
  return existing.some(
    (payment) =>
      payment.rental_contract_id === candidate.rentalContractId &&
      roundMoney(Number(payment.value)) === roundMoney(candidate.value) &&
      payment.paid_at.slice(0, 10) === candidateDay,
  );
}

export type PaymentKind = 'full' | 'partial' | 'advance' | 'late';

/**
 * Clasificación de un pago para exhibirlo en el historial:
 * - advance: pagado antes del vencimiento.
 * - late: pagado después del vencimiento.
 * - full: cubre el total a pagar (sin mora).
 * - partial: no cubre el total a pagar.
 */
export function classifyPayment(
  value: number,
  totalDue: number,
  dueDate: string | Date,
  paidAt: string | Date,
): PaymentKind {
  const daysLate = daysBetween(new Date(dueDate), new Date(paidAt));
  if (daysLate < 0) return 'advance';
  if (daysLate > 0) return 'late';
  return roundMoney(value) >= roundMoney(totalDue) ? 'full' : 'partial';
}

export interface ReceiptBreakdown {
  receiptNumber: string;
  referenceMonth: string;
  tenantName: string;
  propertyTitle: string;
  originalValue: number;
  dueDate: string;
  paidAt: string;
  daysLate: number;
  fineValue: number;
  interestValue: number;
  correctionValue: number;
  discountValue: number;
  totalDue: number;
  totalPaid: number;
  pendingBalance: number;
  hasLateRule: boolean;
}

export interface ReceiptBreakdownInput {
  receiptNumber: string;
  referenceMonth: string;
  tenantName: string;
  propertyTitle: string;
  charge: ChargeAmounts & { dueDate: string };
  paymentValue: number;
  paidAt: string;
  late: LateCharges;
}

/** Desglose completo de un recibo, listo para exhibir y para el PDF. */
export function buildReceiptBreakdown(input: ReceiptBreakdownInput): ReceiptBreakdown {
  const totalDue = computeChargeTotalDue(input.charge);
  // `charge.paidValue` es el pagado acumulado del cargo (incluye este
  // pago cuando el recibo se genera después de registrarlo).
  const pendingBalance = Math.max(0, roundMoney(totalDue - input.charge.paidValue));
  return {
    receiptNumber: input.receiptNumber,
    referenceMonth: input.referenceMonth,
    tenantName: input.tenantName,
    propertyTitle: input.propertyTitle,
    originalValue: roundMoney(input.charge.expectedValue),
    dueDate: input.charge.dueDate,
    paidAt: input.paidAt,
    daysLate: input.late.daysLate,
    fineValue: roundMoney(input.late.fineValue),
    interestValue: roundMoney(input.late.interestValue),
    correctionValue: roundMoney(input.charge.correctionValue),
    discountValue: roundMoney(input.charge.discountValue),
    totalDue,
    totalPaid: roundMoney(input.paymentValue),
    pendingBalance,
    hasLateRule: input.late.hasLateRule,
  };
}
