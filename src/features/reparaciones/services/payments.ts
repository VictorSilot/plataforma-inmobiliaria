import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { roundMoney } from './totals';
import { uploadRepairDocument } from './documents';
import type {
  ReimbursementAgreement,
  ReimbursementAgreementWithRelations,
  RepairPayment,
  RepairProject,
} from '../types';
import type { ReimbursementAgreementFormValues, RepairPaymentFormValues } from '../validation';

/**
 * Servicio de pagos de reparación y de reembolsos (Etapa 9).
 *
 * Pagos: registro MANUAL. La plataforma NUNCA simula ni ejecuta un
 * pago. Al registrar un pago, el `actual_value` del proyecto se
 * actualiza a la suma de los pagos (lo realmente invertido).
 *
 * Reembolsos: un acuerdo registra cuánto se invirtió, cuánto se
 * reembolsó y cuánto falta. La regla central, aplicada en el servicio
 * Y en la base (CHECK de la migración 009), es:
 *
 *   NUNCA se puede reembolsar más que el gasto aprobado / invertido.
 *
 * - Al crear el acuerdo, `invested_value` no puede superar el valor
 *   aprobado del proyecto (si el proyecto tiene uno).
 * - Al registrar un reembolso, el monto no puede superar el saldo
 *   pendiente del acuerdo (`balance_value`).
 * - Cuando el saldo llega a cero, el acuerdo pasa a
 *   'fully_reimbursed' y el proyecto concluido se muestra como
 *   "Reembolsada".
 */

/** Pagos de un proyecto, del más antiguo al más reciente. */
export async function listRepairPayments(
  companyId: string,
  repairProjectId: string,
): Promise<RepairPayment[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('repair_payments')
    .select('*')
    .eq('company_id', companyId)
    .eq('repair_project_id', repairProjectId)
    .order('paid_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RepairPayment[];
}

/**
 * Registra un pago manual de reparación. Si se adjunta un
 * comprobante (foto o PDF), se sube al bucket `repair-documents` con
 * degradación a "pendiente/..." si Storage falla. Actualiza el
 * `actual_value` del proyecto a la suma de sus pagos.
 */
export async function registerRepairPayment(
  companyId: string,
  repairProjectId: string,
  input: RepairPaymentFormValues,
  paidBy: string | null,
  receiptFile?: File | null,
): Promise<{ payment: RepairPayment; receiptUploaded: boolean }> {
  const supabase = requireSupabase();

  let receiptStoragePath: string | null = null;
  let receiptUploaded = false;
  if (receiptFile) {
    const upload = await uploadRepairDocument(companyId, repairProjectId, receiptFile);
    receiptStoragePath = upload.storagePath;
    receiptUploaded = upload.uploaded;
  }

  const { data, error } = await supabase
    .from('repair_payments')
    .insert({
      company_id: companyId,
      repair_project_id: repairProjectId,
      paid_at: new Date(`${input.paid_at}T12:00:00`).toISOString(),
      value: input.value,
      payment_method: input.payment_method || null,
      paid_by: paidBy,
      receipt_storage_path: receiptStoragePath,
      financial_transaction_id: null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));

  // Mantiene actual_value = suma de los pagos del proyecto.
  const payments = await listRepairPayments(companyId, repairProjectId);
  const totalPaid = roundMoney(payments.reduce((acc, payment) => acc + payment.value, 0));
  const { error: projectError } = await supabase
    .from('repair_projects')
    .update({ actual_value: totalPaid })
    .eq('company_id', companyId)
    .eq('id', repairProjectId);
  if (projectError) throw new Error(errorMessage(projectError));

  return { payment: data as RepairPayment, receiptUploaded };
}

/** Acuerdos de reembolso de un proyecto, del más antiguo al más reciente. */
export async function listReimbursementAgreements(
  companyId: string,
  repairProjectId: string,
): Promise<ReimbursementAgreementWithRelations[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('reimbursement_agreements')
    .select('*')
    .eq('company_id', companyId)
    .eq('repair_project_id', repairProjectId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(errorMessage(error));
  const agreements = (data ?? []) as ReimbursementAgreement[];

  const recipientIds = [
    ...new Set(agreements.map((a) => a.recipient_id).filter((id): id is string => id !== null)),
  ];
  let nameById = new Map<string, string>();
  if (recipientIds.length > 0) {
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('id, full_name')
      .in('id', recipientIds);
    if (contactsError) throw new Error(errorMessage(contactsError));
    nameById = new Map(
      ((contacts ?? []) as Array<{ id: string; full_name: string }>).map((c) => [
        c.id,
        c.full_name,
      ]),
    );
  }

  return agreements.map((agreement) => ({
    ...agreement,
    recipient_name: agreement.recipient_id ? (nameById.get(agreement.recipient_id) ?? null) : null,
  }));
}

/**
 * Crea un acuerdo de reembolso. El valor a reembolsar no puede
 * superar el valor aprobado del proyecto (si el proyecto tiene uno):
 * nunca se reembolsa más que el gasto aprobado.
 */
export async function createReimbursementAgreement(
  companyId: string,
  repairProjectId: string,
  input: ReimbursementAgreementFormValues,
): Promise<ReimbursementAgreement> {
  const supabase = requireSupabase();
  const { data: project, error: projectError } = await supabase
    .from('repair_projects')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', repairProjectId)
    .maybeSingle();
  if (projectError) throw new Error(errorMessage(projectError));
  if (!project) throw new Error('Reparación no encontrada o no pertenece a tu empresa.');
  const repair = project as RepairProject;
  if (repair.approved_value !== null && input.invested_value > repair.approved_value) {
    throw new Error('El valor a reembolsar no puede superar el valor aprobado del gasto.');
  }

  const { data, error } = await supabase
    .from('reimbursement_agreements')
    .insert({
      company_id: companyId,
      repair_project_id: repairProjectId,
      rental_contract_id: input.rental_contract_id || null,
      recipient_id: input.recipient_id,
      invested_value: input.invested_value,
      reimbursed_value: 0,
      balance_value: input.invested_value,
      expected_recovery_date: input.expected_recovery_date || null,
      status: 'active',
      terms: input.terms?.trim() || null,
    })
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ReimbursementAgreement;
}

/**
 * Registra un reembolso parcial contra un acuerdo. BLOQUEA el
 * reembolso cuando el monto supera el saldo pendiente del acuerdo.
 * Cuando el saldo llega a cero, el acuerdo pasa a 'fully_reimbursed'.
 */
export async function registerReimbursement(
  companyId: string,
  agreementId: string,
  amount: number,
): Promise<ReimbursementAgreement> {
  const supabase = requireSupabase();
  if (amount <= 0) {
    throw new Error('El valor del reembolso debe ser mayor que 0.');
  }

  const { data: current, error: readError } = await supabase
    .from('reimbursement_agreements')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', agreementId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Acuerdo de reembolso no encontrado o no pertenece a tu empresa.');
  const agreement = current as ReimbursementAgreement;
  if (agreement.status !== 'active') {
    throw new Error('Solo se puede reembolsar un acuerdo activo.');
  }
  if (amount > agreement.balance_value) {
    throw new Error(
      `El reembolso no puede superar el saldo pendiente de ${agreement.balance_value}.`,
    );
  }

  const newReimbursed = roundMoney(agreement.reimbursed_value + amount);
  const newBalance = roundMoney(agreement.balance_value - amount);
  const { data, error } = await supabase
    .from('reimbursement_agreements')
    .update({
      reimbursed_value: newReimbursed,
      balance_value: newBalance,
      status: newBalance === 0 ? 'fully_reimbursed' : 'active',
    })
    .eq('company_id', companyId)
    .eq('id', agreementId)
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as ReimbursementAgreement;
}
