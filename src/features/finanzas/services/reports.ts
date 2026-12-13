import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import {
  computeCashFlow,
  computeMonthlyResult,
  daysOverdue,
  isOverdueTransaction,
} from './money';
import type {
  CashFlow,
  FinancialTransaction,
  FinancialTransactionWithRelations,
  MonthlyResult,
} from '../types';
import { listTransactions } from './transactions';

/**
 * Serviço de relatórios financeiros (Etapa 12).
 *
 * Todos os relatórios são calculados a partir de financial_transactions (a
 * única fonte de verdade de caixa, §1.4): apenas as movimentações com
 * status 'paid' entram no fluxo de caixa e no resultado
 * mensal; os pendentes são contas a receber/pagar e se informam
 * à parte, com seu vencimento. O dinheiro de terceiros nunca se mistura
 * com o resultado próprio.
 *
 * monthly_results é uma tabela DERIVADA: recalculateMonthlyResult a
 * recalcula a partir de as movimentações e a guarda (upsert por
 * company_id + reference_month).
 */

export interface OverdueItem {
  transaction: FinancialTransactionWithRelations;
  daysOverdue: number;
}

/** Fluxo de caixa de um período [startDate, endDate] (AAAA-MM-DD). */
export async function getCashFlow(
  companyId: string,
  startDate: string,
  endDate: string,
): Promise<CashFlow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_transactions')
    .select('transaction_type, money_type, value, status, paid_at')
    .eq('company_id', companyId)
    .eq('status', 'paid');
  if (error) throw new Error(errorMessage(error));
  const movements = (data ?? []) as Array<
    Pick<FinancialTransaction, 'transaction_type' | 'money_type' | 'value' | 'status' | 'paid_at'>
  >;
  return computeCashFlow(movements, startDate, endDate);
}

/**
 * Resultado mensal de um mês (AAAA-MM), calculado a partir das
 * movimentações. Não lê monthly_results: é a fonte do recalculo.
 */
export async function getMonthlyResult(
  companyId: string,
  referenceMonth: string,
): Promise<
  Pick<
    MonthlyResult,
    'total_income' | 'total_expense' | 'total_third_party_in' | 'total_third_party_out' | 'net_result'
  >
> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('financial_transactions')
    .select('transaction_type, money_type, value, status, paid_at')
    .eq('company_id', companyId)
    .eq('status', 'paid');
  if (error) throw new Error(errorMessage(error));
  const movements = (data ?? []) as Array<
    Pick<FinancialTransaction, 'transaction_type' | 'money_type' | 'value' | 'status' | 'paid_at'>
  >;
  return computeMonthlyResult(movements, referenceMonth);
}

/**
 * Recalcula e guarda o resumo mensal de um mês (upsert por
 * company_id + reference_month). Retorna a linha guardada.
 */
export async function recalculateMonthlyResult(
  companyId: string,
  referenceMonth: string,
): Promise<MonthlyResult> {
  const totals = await getMonthlyResult(companyId, referenceMonth);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('monthly_results')
    .upsert(
      {
        company_id: companyId,
        reference_month: referenceMonth,
        total_income: totals.total_income,
        total_expense: totals.total_expense,
        total_third_party_in: totals.total_third_party_in,
        total_third_party_out: totals.total_third_party_out,
        net_result: totals.net_result,
        calculated_at: new Date().toISOString(),
      },
      { onConflict: 'company_id,reference_month' },
    )
    .select()
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as MonthlyResult;
}

/** Resumos mensais guardados, do mais recente ao mais antigo. */
export async function listMonthlyResults(companyId: string): Promise<MonthlyResult[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('monthly_results')
    .select('*')
    .eq('company_id', companyId)
    .order('reference_month', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as MonthlyResult[];
}

/**
 * Contas a receber vencidas: movimentações 'receivable' pendentes
 * ou parcialmente pagos cujo vencimento já passou (ou com status
 * guardado 'overdue'). Dinheiro de terceiros incluído: se marca como
 * tal na interface.
 */
export async function listOverdueReceivables(
  companyId: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<OverdueItem[]> {
  const transactions = await listTransactions(companyId, { transactionType: 'receivable' });
  return transactions
    .filter((tx) => isOverdueTransaction(tx, today))
    .map((transaction) => ({ transaction, daysOverdue: daysOverdue(transaction.due_date, today) }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
}

/**
 * Contas a pagar vencidas: movimentações 'payable' ou 'expense'
 * pendentes ou parcialmente pagos cujo vencimento já passou (o com
 * status guardado 'overdue').
 */
export async function listOverduePayables(
  companyId: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<OverdueItem[]> {
  const [payables, expenses] = await Promise.all([
    listTransactions(companyId, { transactionType: 'payable' }),
    listTransactions(companyId, { transactionType: 'expense' }),
  ]);
  const all = [...payables, ...expenses];
  return all
    .filter((tx) => isOverdueTransaction(tx, today))
    .map((transaction) => ({ transaction, daysOverdue: daysOverdue(transaction.due_date, today) }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
}

export interface DashboardSummary {
  /** Saldo total em caixa (todas as contas ativas). */
  totalBalance: number;
  /** Dinheiro próprio em caixa. */
  ownBalance: number;
  /** Dinheiro de terceiros em trânsito em caixa. */
  thirdPartyBalance: number;
  /** Fluxo do mês atual. */
  currentMonth: CashFlow;
  /** A receber vencidas (quantidade e total). */
  overdueReceivablesCount: number;
  overdueReceivablesTotal: number;
  /** A pagar vencidas (quantidade e total). */
  overduePayablesCount: number;
  overduePayablesTotal: number;
  /** Vínculos de conciliação pendentes (aluguéis, reparos, liquidações, comissões). */
  pendingLinks: number;
}

/**
 * Resumo do painel financeiro. Usàs contas com saldo, o fluxo
 * do mês atual e as listas de vencidos; a contagem de vínculos
 * pendentes é informada por quem chama (services/reconciliation.ts) para
 * não criar um ciclo de importação.
 */
export function buildDashboardSummary(args: {
  totalBalance: number;
  ownBalance: number;
  thirdPartyBalance: number;
  currentMonth: CashFlow;
  overdueReceivables: OverdueItem[];
  overduePayables: OverdueItem[];
  pendingLinks: number;
}): DashboardSummary {
  return {
    totalBalance: args.totalBalance,
    ownBalance: args.ownBalance,
    thirdPartyBalance: args.thirdPartyBalance,
    currentMonth: args.currentMonth,
    overdueReceivablesCount: args.overdueReceivables.length,
    overdueReceivablesTotal: args.overdueReceivables.reduce(
      (acc, item) => acc + item.transaction.value,
      0,
    ),
    overduePayablesCount: args.overduePayables.length,
    overduePayablesTotal: args.overduePayables.reduce(
      (acc, item) => acc + item.transaction.value,
      0,
    ),
    pendingLinks: args.pendingLinks,
  };
}
