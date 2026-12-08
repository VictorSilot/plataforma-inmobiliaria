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
 * Servicio de reportes financieros (Etapa 12).
 *
 * Todos los reportes se calculan desde financial_transactions (la
 * única fuente de verdad de caja, §1.4): solo los movimientos con
 * status 'paid' entran en el flujo de caja y en el resultado
 * mensual; los pendientes son cuentas por cobrar/pagar y se informan
 * aparte, con su vencimiento. El dinero de terceros nunca se mezcla
 * con el resultado propio.
 *
 * monthly_results es una tabla DERIVADA: recalculateMonthlyResult la
 * vuelve a calcular desde los movimientos y la guarda (upsert por
 * company_id + reference_month).
 */

export interface OverdueItem {
  transaction: FinancialTransactionWithRelations;
  daysOverdue: number;
}

/** Flujo de caja de un período [startDate, endDate] (AAAA-MM-DD). */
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
 * Resultado mensual de un mes (AAAA-MM), calculado desde los
 * movimientos. No lee monthly_results: es la fuente del recalculo.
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
 * Recalcula y guarda el resumen mensual de un mes (upsert por
 * company_id + reference_month). Devuelve la fila guardada.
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

/** Resúmenes mensuales guardados, del más reciente al más antiguo. */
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
 * Cuentas por cobrar vencidas: movimientos 'receivable' pendientes
 * o parcialmente pagados cuyo vencimiento ya pasó (o con status
 * guardado 'overdue'). Dinero de terceros incluido: se marca como
 * tal en la interfaz.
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
 * Cuentas por pagar vencidas: movimientos 'payable' o 'expense'
 * pendientes o parcialmente pagados cuyo vencimiento ya pasó (o con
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
  /** Saldo total en caja (todas las cuentas activas). */
  totalBalance: number;
  /** Dinero propio en caja. */
  ownBalance: number;
  /** Dinero de terceros en tránsito en caja. */
  thirdPartyBalance: number;
  /** Flujo del mes actual. */
  currentMonth: CashFlow;
  /** Por cobrar vencidas (cantidad y total). */
  overdueReceivablesCount: number;
  overdueReceivablesTotal: number;
  /** Por pagar vencidas (cantidad y total). */
  overduePayablesCount: number;
  overduePayablesTotal: number;
  /** Enlaces de conciliación pendientes (alquileres, reparaciones, liquidaciones, comisiones). */
  pendingLinks: number;
}

/**
 * Resumen del panel financiero. Usa las cuentas con saldo, el flujo
 * del mes actual y las listas de vencidos; el conteo de enlaces
 * pendientes lo aporta quien llama (services/reconciliation.ts) para
 * no crear un ciclo de importación.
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
