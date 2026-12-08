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
 * Servicio de pagos y recibos (Etapa 7).
 *
 * Los pagos se registran MANUALMENTE: la plataforma nunca simula un
 * pago ni se conecta a bancos o pasarelas (ver plan de ejecución,
 * Etapa 7 "Explícitamente NO incluido").
 *
 * Registrar un pago:
 *   1. Calcula multa e interés SOLO con la regla de mora del propio
 *      contrato (si no hay regla, no hay multa ni interés).
 *   2. Comprueba duplicados (mismo alquiler + valor + fecha). Si hay
 *      uno y el usuario no lo confirmó, rechaza con un error claro;
 *      la interfaz muestra el aviso y deja confirmar.
 *   3. Inserta el pago, actualiza el cargo (pagado acumulado, multa,
 *      interés, descuento, estado, días de atraso) y crea el recibo.
 *
 * Corrección con trazabilidad: un pago erróneo NUNCA se borra en
 * silencio. Se actualiza el registro y se añade una nota de corrección
 * (fecha, valores anterior/nuevo y motivo) al campo `reference` del
 * propio pago, y se recalcula el cargo. La auditoría completa en
 * audit_log (escritura vía service_role) llega en la Etapa 15; la
 * migración 001 no permite insertar en audit_log desde la aplicación.
 */

/** Fecha (yyyy-MM-dd) como instante UTC al mediodía (evita cambios de día por zona horaria). */
export function dateToTimestamp(date: string): string {
  return `${date}T12:00:00.000Z`;
}

export interface DuplicatePaymentCheck {
  payment: RentPayment;
}

/** Pagos ya registrados con el mismo alquiler, valor y fecha de pago. */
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
  /** Total a pagar del cargo después de aplicar multa/interés/descuento. */
  chargeTotalDue: number;
  /** Saldo pendiente del cargo después de este pago. */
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
 * Registra un pago manual en un cargo y crea su recibo.
 * Lanza un error si ya existe un pago duplicado y no se confirmó.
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
      'Ya existe un pago con el mismo alquiler, valor y fecha. Revisa si es un duplicado y confirma para registrarlo de todos modos.',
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

/** Un pago con su cargo, o null si no existe en esta empresa. */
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

/** Recibos de un alquiler (por fecha de emisión, los más recientes primero). */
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

/** Un recibo, o null si no existe en esta empresa. */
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

/** Cancela un recibo (borrado lógico: el registro se conserva). */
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
 * Corrige un pago con trazabilidad: nunca se borra el registro. La
 * corrección actualiza valor/fecha/método y añade una nota con fecha,
 * valores anterior y nuevo, y motivo al campo `reference` del pago;
 * el cargo se recalcula con el valor corregido. Devuelve el pago
 * actualizado.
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
    `[Corrección ${today}] Valor ${oldValue.toFixed(2)} → ${input.value.toFixed(2)}; ` +
    `fecha ${oldDate} → ${input.paid_at}. Motivo: ${input.reason.trim()}`;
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

/** Estado de exhibición de un cargo (para el calendario y la ficha). */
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
