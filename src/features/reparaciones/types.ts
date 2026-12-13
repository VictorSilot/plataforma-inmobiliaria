/**
 * Tipos de reparações, investimentos e reembolsos (Etapa 9).
 *
 * Coincidem com as tabelas da migração 009 e com o modelo de dados
 * §10, mais as extensões documentadas no cabeçalho da
 * migração (kind, approved_by/approved_at/approved_value,
 * receipt_storage_path, recipient_id).
 *
 * O valor do investimento NUNCA é confundido com o valor da locação:
 * o investimento fica em repair_projects/repair_payments e a locação em
 * rental_contracts.monthly_value; são tabelas e colunas distintas.
 */

import type { PaymentMethod } from '@/features/alquileres/types';

/** Classificação do projeto (extensão documentada da 009). */
export type RepairKind = 'repair' | 'investment';

/** Estados do modelo §2 (repair_status). */
export type RepairStatus = 'planned' | 'quoted' | 'approved' | 'in_progress' | 'done' | 'cancelled';

/**
 * Estado de exibição. "Reembolsada" é DERIVADO, não um valor da
 * base: projeto done + acordo de reembolso fully_reimbursed.
 */
export type RepairDisplayStatus = RepairStatus | 'reimbursed';

export type RepairItemStatus = 'pending' | 'done' | 'cancelled';

export type QuoteStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export type ReimbursementStatus = 'active' | 'fully_reimbursed' | 'written_off' | 'cancelled';

export const REPAIR_KIND_LABELS: Record<RepairKind, string> = {
  repair: 'Reparação',
  investment: 'Investimento / melhoria',
};

export const REPAIR_STATUS_LABELS: Record<RepairDisplayStatus, string> = {
  planned: 'Pendente',
  quoted: 'Orçada',
  approved: 'Aprovada',
  in_progress: 'Em execução',
  done: 'Concluída',
  reimbursed: 'Reembolsada',
  cancelled: 'Cancelada',
};

export const REPAIR_ITEM_STATUS_LABELS: Record<RepairItemStatus, string> = {
  pending: 'Pendente',
  done: 'Concluído',
  cancelled: 'Cancelado',
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  expired: 'Vencido',
};

export const REIMBURSEMENT_STATUS_LABELS: Record<ReimbursementStatus, string> = {
  active: 'Ativo',
  fully_reimbursed: 'Totalmente reembolsado',
  written_off: 'Baixado',
  cancelled: 'Cancelado',
};

export interface RepairProject {
  id: string;
  company_id: string;
  property_id: string;
  owner_id: string | null;
  rental_contract_id: string | null;
  title: string;
  description: string | null;
  kind: RepairKind;
  status: RepairStatus;
  estimated_value: number | null;
  actual_value: number | null;
  start_date: string | null;
  end_date: string | null;
  /** Quem aprovou o gasto (extensão documentada da 009). */
  approved_by: string | null;
  approved_at: string | null;
  approved_value: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Projeto com imóvel, proprietário e locação resolvidos. */
export interface RepairProjectWithRelations extends RepairProject {
  property_code: string;
  property_title: string;
  property_address: string;
  owner_name: string | null;
  rental_label: string | null;
}

export interface RepairItem {
  id: string;
  company_id: string;
  repair_project_id: string;
  description: string;
  quantity: number;
  unit_value: number | null;
  total_value: number | null;
  status: RepairItemStatus;
  supplier_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RepairQuote {
  id: string;
  company_id: string;
  repair_project_id: string;
  supplier_id: string | null;
  value: number;
  valid_until: string | null;
  document_storage_path: string | null;
  status: QuoteStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RepairPayment {
  id: string;
  company_id: string;
  repair_project_id: string;
  paid_at: string;
  value: number;
  payment_method: PaymentMethod | null;
  paid_by: string | null;
  receipt_storage_path: string | null;
  financial_transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReimbursementAgreement {
  id: string;
  company_id: string;
  repair_project_id: string;
  rental_contract_id: string | null;
  /** Contato que recebe o reembolso (locatário ou proprietário). */
  recipient_id: string | null;
  invested_value: number;
  reimbursed_value: number;
  balance_value: number;
  expected_recovery_date: string | null;
  status: ReimbursementStatus;
  terms: string | null;
  created_at: string;
  updated_at: string;
}

/** Acordo de reembolso com o nome do destinatário resolvido. */
export interface ReimbursementAgreementWithRelations extends ReimbursementAgreement {
  recipient_name: string | null;
}

/**
 * Totais de um projeto, calculados a partir dos registros reais
 * (ver services/totals.ts). Nenhum é um valor salvo à mão.
 */
export interface RepairTotals {
  /** Investimento inicial previsto (estimated_value, ou soma de itens se não há estimado). */
  initialInvestment: number;
  /** O pago acima do investimento inicial (0 se não há sobrecusto). */
  additionalExpenses: number;
  /** Total investido = investimento inicial + gastos adicionais. */
  totalInvested: number;
  /** Soma dos pagamentos registrados. */
  totalPaid: number;
  /** Soma reembolsada em todos os acordos do projeto. */
  reimbursedValue: number;
  /** Saldo pendente = total investido − reembolsado (nunca negativo). */
  pendingBalance: number;
  /** Data prevista de recuperação mais próxima entre os acordos ativos. */
  expectedRecoveryDate: string | null;
}

/** Opciones dos listas suspensas dos formulários de reparação. */
export interface RepairOptions {
  properties: Array<{ id: string; code: string; title: string; status: string }>;
  contacts: Array<{ id: string; full_name: string; phone: string | null }>;
  rentals: Array<{ id: string; property_id: string; label: string }>;
}
