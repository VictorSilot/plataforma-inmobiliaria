import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  chargeDisplayStatus,
  computeChargePending,
  computeChargeTotalDue,
  computeLateCharges,
  isDuplicatePayment,
  roundMoney,
  type LateCharges,
} from './money';
import type { RentCharge, RentPayment, RentReceipt, RentalContract } from '../types';
import type {
  PaymentCorrectionFormValues,
  PaymentFormValues,
} from '../validation';

/**
 * Serviço de pagamentos e recibos (Etapa 7).
 *
 * Os pagamentos são registrados MANUALMENTE: a plataforma nunca simula um
 * pagamento nem se conecta a bancos ou gateways (ver plano de execução,
 * Etapa 7 "Explicitamente NÃO incluído").
 *
 * Registrar um pagamento:
 *   1. Calcula multa e juros SÓ com a regra de mora do próprio
 *      contrato (se não houver regra, não há multa nem juros).
 *   2. Verifica duplicidades (mesma locação + valor + data). Se houver
 *      uma e o usuário não a confirmou, rejeita com um erro claro;
 *      a interface mostra o aviso e permite confirmar.
 *   3. Insere o pagamento, atualiza a cobrança (pago acumulado, multa,
 *      juros, desconto, estado, dias de atraso) e cria o recibo.
 *
 * Correção com rastreabilidade: um pagamento errado NUNCA é apagado em
 * silêncio. Atualiza-se o registro e acrescenta-se uma nota de correção
 * (data, valores anterior/novo e motivo) ao campo `reference` do
 * próprio pagamento, e a cobrança é recalculada. A auditoria completa em
 * audit_log (escrita via service_role) chega na Etapa 15; a
 * migração 001 não permite inserir em audit_log a partir da aplicação.
 */

/** Data (yyyy-MM-dd) como instante UTC ao meio-dia (evita mudanças de dia por fuso horário). */
export function dateToTimestamp(date: string): string {
  return `${date}T12:00:00.000Z`;
}

export interface DuplicatePaymentCheck {
  payment: RentPayment;
}

/** Pagamentos já registrados com a mesma locação, valor e data de pagamento. */
export async function findDuplicatePayments(
  companyId: string,
  rentalContractId: string,
  value: number,
  paidDate: string,
): Promise<RentPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_payments')
    .select('*')
    .eq('company_id', companyId)
    .eq('rental_contract_id', rentalContractId)
    .eq('value', value);
  if (error) throw new Error(errorMessage(error));
  const candidates = (data ?? []) as RentPayment[];
  return candidates.filter((payment) =>
    isDuplicatePayment(
      [payment],
      { rentalContractId, value, paidDate },
    ),
  );
}

export interface RegisterPaymentResult {
  payment: RentPayment;
  receipt: RentReceipt;
  late: LateCharges;
  /** Total a pagar da cobrança depois de aplicar multa/juros/desconto. */
  chargeTotalDue: number;
  /** Saldo pendente da cobrança depois deste pagamento. */
  chargePending: number;
}

function nextChargeStatus(charge: RentCharge): RentCharge['status'] {
  const pending = computeChargePending({
    expectedValue: charge.expected_value,
    fineValue: charge.fine_value,
    interestValue: charge.interest_value,
    correctionValue: charge.correction_value,
    discountValue: charge.discount_value,
    paidValue: charge.paid_value,
  });
  if (pending <= 0) return 'paid';
  if (charge.paid_value > 0) return 'partially_paid';
  return charge.status === 'overdue' ? 'overdue' : 'pending';
}

/**
 * Registra um pagamento manual em uma cobrança e cria seu recibo.
 * Lança um erro se já existir um pagamento duplicado e não tiver sido confirmado.
 */
export async function registerPayment(
  companyId: string,
  charge: RentCharge,
  rental: RentalContract,
  input: PaymentFormValues,
  receivedBy: string | null,
): Promise<RegisterPaymentResult> {
  const supabase = requireSupabase();

  const duplicates = await findDuplicatePayments(
    companyId,
    rental.id,
    input.value,
    input.paid_at,
  );
  if (duplicates.length > 0 && !input.duplicate_confirmed) {
    throw new Error(
      'Já existe um pagamento com a mesma locação, valor e data. Verifique se é uma duplicidade e confirme para registrá-lo mesmo assim.',
    );
  }

  const late = computeLateCharges(charge.expected_value, charge.due_date, input.paid_at, {
    finePercent: rental.fine_percent,
    interestPercentMonthly: rental.interest_percent_monthly,
  });

  const discountValue = roundMoney(
    charge.discount_value + (input.discount_value ?? 0),
  );
  const updatedCharge: RentCharge = {
    ...charge,
    paid_value: roundMoney(charge.paid_value + input.value),
    fine_value: late.daysLate > 0 ? roundMoney(charge.fine_value + late.fineValue) : charge.fine_value,
    interest_value:
      late.daysLate > 0 ? roundMoney(charge.interest_value + late.interestValue) : charge.interest_value,
    discount_value: discountValue,
    days_late: late.daysLate,
  };
  updatedCharge.status = nextChargeStatus(updatedCharge);

  const { data: paymentData, error: paymentError } = await supabase
    .from('rent_payments')
    .insert({
      company_id: companyId,
      rent_charge_id: charge.id,
      rental_contract_id: rental.id,
      paid_at: dateToTimestamp(input.paid_at),
      value: input.value,
      payment_method: input.payment_method || null,
      reference: input.reference?.trim() || null,
      received_by: receivedBy,
    })
    .select()
    .single();
  if (paymentError) throw new Error(errorMessage(paymentError));
  const payment = paymentData as RentPayment;

  const { error: chargeError } = await supabase
    .from('rent_charges')
    .update({
      paid_value: updatedCharge.paid_value,
      fine_value: updatedCharge.fine_value,
      interest_value: updatedCharge.interest_value,
      discount_value: updatedCharge.discount_value,
      status: updatedCharge.status,
      days_late: updatedCharge.days_late,
    })
    .eq('id', charge.id);
  if (chargeError) throw new Error(errorMessage(chargeError));

  const receiptNumber = `REC-${input.paid_at.slice(0, 4)}-${payment.id.slice(0, 8).toUpperCase()}`;
  const { data: receiptData, error: receiptError } = await supabase
    .from('rent_receipts')
    .insert({
      company_id: companyId,
      rent_payment_id: payment.id,
      receipt_number: receiptNumber,
      status: 'issued',
    })
    .select()
    .single();
  if (receiptError) throw new Error(errorMessage(receiptError));

  return {
    payment,
    receipt: receiptData as RentReceipt,
    late,
    chargeTotalDue: computeChargeTotalDue({
      expectedValue: updatedCharge.expected_value,
      fineValue: updatedCharge.fine_value,
      interestValue: updatedCharge.interest_value,
      correctionValue: updatedCharge.correction_value,
      discountValue: updatedCharge.discount_value,
      paidValue: updatedCharge.paid_value,
    }),
    chargePending: computeChargePending({
      expectedValue: updatedCharge.expected_value,
      fineValue: updatedCharge.fine_value,
      interestValue: updatedCharge.interest_value,
      correctionValue: updatedCharge.correction_value,
      discountValue: updatedCharge.discount_value,
      paidValue: updatedCharge.paid_value,
    }),
  };
}

/** Um pagamento com sua cobrança, ou null se não existir nesta empresa. */
export async function getPayment(
  companyId: string,
  paymentId: string,
): Promise<RentPayment | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_payments')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', paymentId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as RentPayment | null;
}

/** Recibos de uma locação (por data de emissão, os mais recentes primeiro). */
export async function listReceiptsByRental(
  companyId: string,
  rentalId: string,
): Promise<RentReceipt[]> {
  const supabase = requireSupabase();
  const { data: payments, error: paymentsError } = await supabase
    .from('rent_payments')
    .select('id')
    .eq('company_id', companyId)
    .eq('rental_contract_id', rentalId);
  if (paymentsError) throw new Error(errorMessage(paymentsError));
  const paymentIds = ((payments ?? []) as Array<{ id: string }>).map((p) => p.id);
  if (paymentIds.length === 0) return [];
  const { data, error } = await supabase
    .from('rent_receipts')
    .select('*')
    .eq('company_id', companyId)
    .in('rent_payment_id', paymentIds)
    .order('issued_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RentReceipt[];
}

/** Um recibo, ou null se não existir nesta empresa. */
export async function getReceipt(
  companyId: string,
  receiptId: string,
): Promise<RentReceipt | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('rent_receipts')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', receiptId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return (data ?? null) as RentReceipt | null;
}

/** Cancela um recibo (exclusão lógica: o registro é conservado). */
export async function cancelReceipt(receiptId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('rent_receipts')
    .update({ status: 'cancelled' })
    .eq('id', receiptId);
  if (error) throw new Error(errorMessage(error));
}

export interface CorrectPaymentResult {
  payment: RentPayment;
  chargePending: number;
}

/**
 * Corrige um pagamento com rastreabilidade: o registro nunca é apagado. A
 * correção atualiza valor/data/método e acrescenta uma nota com data,
 * valores anterior e novo, e motivo ao campo `reference` do pagamento;
 * a cobrança é recalculada com o valor corrigido. Retorna o pagamento
 * atualizado.
 */
export async function correctPayment(
  payment: RentPayment,
  charge: RentCharge,
  input: PaymentCorrectionFormValues,
): Promise<CorrectPaymentResult> {
  const supabase = requireSupabase();

  const today = new Date().toISOString().slice(0, 10);
  const oldValue = roundMoney(Number(payment.value));
  const oldDate = String(payment.paid_at).slice(0, 10);
  const correctionNote =
    `[Correção ${today}] Valor ${oldValue.toFixed(2)} → ${input.value.toFixed(2)}; ` +
    `data ${oldDate} → ${input.paid_at}. Motivo: ${input.reason.trim()}`;
  const newReference = [payment.reference, correctionNote].filter(Boolean).join(' | ');

  const updatedCharge: RentCharge = {
    ...charge,
    paid_value: roundMoney(charge.paid_value - oldValue + input.value),
  };
  updatedCharge.status = nextChargeStatus(updatedCharge);

  const { data: updated, error: paymentError } = await supabase
    .from('rent_payments')
    .update({
      value: input.value,
      paid_at: dateToTimestamp(input.paid_at),
      payment_method: input.payment_method || null,
      reference: newReference,
    })
    .eq('id', payment.id)
    .select()
    .single();
  if (paymentError) throw new Error(errorMessage(paymentError));

  const { error: chargeError } = await supabase
    .from('rent_charges')
    .update({
      paid_value: updatedCharge.paid_value,
      status: updatedCharge.status,
    })
    .eq('id', charge.id);
  if (chargeError) throw new Error(errorMessage(chargeError));

  return {
    payment: updated as RentPayment,
    chargePending: computeChargePending({
      expectedValue: updatedCharge.expected_value,
      fineValue: updatedCharge.fine_value,
      interestValue: updatedCharge.interest_value,
      correctionValue: updatedCharge.correction_value,
      discountValue: updatedCharge.discount_value,
      paidValue: updatedCharge.paid_value,
    }),
  };
}

/** Estado de exibição de uma cobrança (para o calendário e a ficha). */
export function getChargeDisplayStatus(charge: RentCharge, today: Date = new Date()) {
  return chargeDisplayStatus(
    {
      status: charge.status,
      dueDate: charge.due_date,
      paidValue: charge.paid_value,
      expectedValue: charge.expected_value,
      fineValue: charge.fine_value,
      interestValue: charge.interest_value,
      correctionValue: charge.correction_value,
      discountValue: charge.discount_value,
    },
    today,
  );
}
