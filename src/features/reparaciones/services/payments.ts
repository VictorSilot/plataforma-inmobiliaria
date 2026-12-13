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
 * Serviço de pagamentos de reparação e de reembolsos (Etapa 9).
 *
 * Pagamentos: registro MANUAL. A plataforma NUNCA simula nem executa um
 * pagamento. Ao registrar um pagamento, o `actual_value` do projeto é
 * atualizado para a soma dos pagamentos (o realmente investido).
 *
 * Reembolsos: um acordo registra quanto se investiu, quanto se
 * reembolsou e quanto falta. A regra central, aplicada no serviço
 * E na base (CHECK da migração 009), é:
 *
 *   NUNCA é possível reembolsar mais que o gasto aprovado / investido.
 *
 * - Ao criar o acordo, `invested_value` não pode ultrapassar o valor
 *   aprovado do projeto (se o projeto tem um).
 * - Ao registrar um reembolso, o valor não pode ultrapassar o saldo
 *   pendente do acordo (`balance_value`).
 * - Quando o saldo chega a zero, o acordo passa a
 *   'fully_reimbursed' e o projeto concluído é mostrado como
 *   "Reembolsada".
 */

/** Pagamentos de um projeto, do mais antigo ao mais recente. */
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
 * Registra um pagamento manual de reparação. Se um comprovante (foto ou PDF) é anexado, é enviado ao bucket `repair-documents` com
 * degradação para "pendiente/..." se Storage falha. Atualiza o
 * `actual_value` do projeto para a soma dos seus pagamentos.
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

  // Mantém actual_value = soma dos pagamentos do projeto.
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

/** Acordos de reembolso de um projeto, do mais antigo ao mais recente. */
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
 * Cria um acordo de reembolso. O valor a reembolsar não pode
 * ultrapassar o valor aprovado do projeto (se o projeto tem um):
 * nunca se reembolsa mais que o gasto aprovado.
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
  if (!project) throw new Error('Reparação não encontrada ou não pertence à sua empresa.');
  const repair = project as RepairProject;
  if (repair.approved_value !== null && input.invested_value > repair.approved_value) {
    throw new Error('O valor a reembolsar não pode ultrapassar o valor aprovado do gasto.');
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
 * Registra um reembolso parcial contra um acordo. BLOQUEIA o
 * reembolso quando o valor supera o saldo pendente do acordo.
 * Quando o saldo chega a zero, o acordo passa a 'fully_reimbursed'.
 */
export async function registerReimbursement(
  companyId: string,
  agreementId: string,
  amount: number,
): Promise<ReimbursementAgreement> {
  const supabase = requireSupabase();
  if (amount <= 0) {
    throw new Error('O valor do reembolso deve ser maior que 0.');
  }

  const { data: current, error: readError } = await supabase
    .from('reimbursement_agreements')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', agreementId)
    .maybeSingle();
  if (readError) throw new Error(errorMessage(readError));
  if (!current) throw new Error('Acordo de reembolso não encontrado ou não pertence à sua empresa.');
  const agreement = current as ReimbursementAgreement;
  if (agreement.status !== 'active') {
    throw new Error('Só é possível reembolsar um acordo ativo.');
  }
  if (amount > agreement.balance_value) {
    throw new Error(
      `O reembolso não pode ultrapassar o saldo pendente de ${agreement.balance_value}.`,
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
