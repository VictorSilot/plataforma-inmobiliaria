/**
 * Matemática de locações (Etapa 7) — funções puras, sem Supabase.
 *
 * Regras aplicadas aqui (e só aqui):
 *
 * - Dinheiro com 2 casas decimais, arredondamento "metade para cima" (round half
 *   up). Nunca float sem arredondar para exibir ou persistir.
 * - Mora SÓ a partir dos parâmetros do próprio contrato de locação
 *   (fine_percent e interest_percent_monthly). Se o contrato NÃO tiver
 *   nenhum dos dois, NÃO se calcula multa nem juros e
 *   `hasLateRule` é false: a interface deve dizer "sem regra de mora
 *   configurada". NUNCA se inventa uma porcentagem.
 *   - Multa: porcentagem única sobre o valor base, se houver atraso.
 *   - Juros: porcentagem mensal, proporcional aos dias (dias/30).
 * - Repasse: líquido = pago pelo locatário − comissão − despesas.
 *   Se não houver porcentagem de comissão configurada, a comissão é 0 e
 *   é informada como "sem comissão configurada".
 * - Comissão de corretor: base × porcentagem da regra configurada,
 *   com piso (min_value) e teto (max_value) se a regra os definir.
 * - Duplicidade de pagamento: mesma locação + mesmo valor + mesma data de
 *   pagamento (dia). É um aviso, não um bloqueio: o usuário confirma.
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Dias corridos entre duas datas (b − a), ignorando a hora. */
export function daysBetween(a: Date, b: Date): number {
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

export interface LateRule {
  /** Multa por atraso (%), ou null se o contrato não a definir. */
  finePercent: number | null;
  /** Juros de mora mensais (%), ou null se o contrato não os definir. */
  interestPercentMonthly: number | null;
}

export interface LateCharges {
  daysLate: number;
  fineValue: number;
  interestValue: number;
  /** false quando o contrato não tem nenhum parâmetro de mora. */
  hasLateRule: boolean;
}

/**
 * Multa e juros por atraso, SÓ se o contrato definir a regra.
 * `paidAt` é a data efetiva do pagamento; se o pagamento for em dia (ou
 * antes), dias de atraso = 0 e não há multa nem juros.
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

/** Total a pagar por uma cobrança: esperado + multa + juros + correção − desconto. */
export function computeChargeTotalDue(charge: ChargeAmounts): number {
  return roundMoney(
    charge.expectedValue +
      charge.fineValue +
      charge.interestValue +
      charge.correctionValue -
      charge.discountValue,
  );
}

/** Saldo pendente de uma cobrança: total a pagar − pago (nunca negativo na exibição). */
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
 * Estado de exibição de uma cobrança no calendário de vencimentos.
 * - paid: a cobrança está paga (ou o saldo pendente é 0).
 * - partial: paga em parte.
 * - cancelled: cancelada.
 * - overdue: vencida sem pagar (ou vencida com pagamento parcial).
 * - due_soon: pendente e com vencimento no mês do calendário.
 * `today` é injetado para poder testar a função com datas fixas.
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
  /** Total pago pelo locatário no mês do repasse. */
  tenantPaidValue: number;
  /** % de comissão de administração, ou null se não houver regra configurada. */
  commissionPercent: number | null;
  /** Despesas autorizadas a descontar. */
  expensesValue: number;
}

export interface SettlementResult {
  tenantPaidValue: number;
  commissionValue: number;
  expensesValue: number;
  netValue: number;
  /** false quando não há porcentagem de comissão configurada. */
  hasCommissionRule: boolean;
}

/**
 * Repasse ao proprietário: líquido = pago − comissão − despesas.
 * Sem porcentagem de comissão configurada, a comissão é 0.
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
 * Comissão de um corretor segundo a regra configurada: base × %.
 * O piso (min_value) e o teto (max_value) da regra, se existirem,
 * limitam o resultado.
 */
export function computeCommission(baseValue: number, rule: CommissionRuleInput): number {
  let value = roundMoney((baseValue * rule.percent) / 100);
  if (rule.minValue !== null) value = Math.max(value, rule.minValue);
  if (rule.maxValue !== null) value = Math.min(value, rule.maxValue);
  return roundMoney(value);
}

export interface PaymentCandidate {
  rentalContractId: string;
  /** Valor do pagamento. */
  value: number;
  /** Data efetiva do pagamento (yyyy-MM-dd ou ISO). */
  paidDate: string;
}

export interface ExistingPayment {
  rental_contract_id: string;
  value: number;
  paid_at: string;
}

/**
 * Detecção de pagamento duplicado: mesma locação + mesmo valor + mesma
 * data de pagamento (dia). Retorna true se já existir um pagamento igual: a
 * interface deve avisar e pedir confirmação, não bloquear em silêncio.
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
 * Classificação de um pagamento para exibi-lo no histórico:
 * - advance: pago antes do vencimento.
 * - late: pago depois do vencimento.
 * - full: cobre o total a pagar (sem mora).
 * - partial: não cobre o total a pagar.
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

/** Detalhamento completo de um recibo, pronto para exibir e para o PDF. */
export function buildReceiptBreakdown(input: ReceiptBreakdownInput): ReceiptBreakdown {
  const totalDue = computeChargeTotalDue(input.charge);
  // `charge.paidValue` é o pago acumulado da cobrança (inclui este
  // pagamento quando o recibo é gerado depois de registrá-lo).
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
