import type { CashFlow, FinancialTransaction, MonthlyResult } from '../types';

/**
 * Matemática financeira (Etapa 12) — funções puras, sem Supabase.
 *
 * Regras que se aplicam aqui (e apenas aqui), todas derivadas do modelo
 * §1.4 y §14 — nenhuma é uma regra financeira inventada:
 *
 * - Dinheiro com 2 decimais, arredondamento "meio para cima" (mesmo
 *   critério que alquileres/services/money.ts y
 *   reparaciones/services/totals.ts). Nunca float sem arredondar para
 *   exibir ou persistir.
 * - Apenas as movimentações com status 'paid' movimentam caixa. Uma movimentação
 *   'pending' ou 'partially_paid' é uma conta a receber/pagar, não
 *   dinheiro em caixa: o modelo não guarda o valor parcialmente
 *   pago (não há coluna paid_value em financial_transactions), assim
 *   que não se pode saber quanto de um 'partially_paid' já entrou.
 * - Sinal: 'income' e 'receivable' somam; 'expense' e 'payable'
 *   subtraem. Um 'receivable' pago é dinheiro que entrou (p. ex. um
 *   recebimento de aluguel); um 'payable' pago é dinheiro que saiu
 *   (p. ex. um repasse ao proprietário).
 * - Dinheiro próprio vs. de terceiros: money_type 'own' é da empresa;
 *   'third_party' é dinheiro de clientes/proprietários em trânsito
 *   (p. ex. o aluguel recebido antes do repasse). O saldo inicial
 *   de uma conta é considerado dinheiro próprio: é o saldo da
 *   empresa ao começar a usar o sistema; o dinheiro de terceiros apenas
 *   entra por movimentações registradas.
 * - Resultado mensal próprio (monthly_results.net_result):
 *   total_income − total_expense, apenas dinheiro próprio pago. O
 *   dinheiro de terceiros se informa à parte (total_third_party_in/out)
 *   e NUNCA forma parte do resultado próprio.
 * - Vencido: uma movimentação está vencido quando seu status guardado é
 *   'overdue', ou quando está 'pending'/'partially_paid' e seu
 *   due_date já passou (comparada com a data de hoje, sem hora).
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sum(values: Array<number | null | undefined>): number {
  return roundMoney(values.reduce<number>((acc, value) => acc + (value ?? 0), 0));
}

/** Valor com sinal de caixa: entradas positivas, saídas negativas. */
export function signedValue(
  transaction: Pick<FinancialTransaction, 'transaction_type' | 'value'>,
): number {
  if (transaction.transaction_type === 'income' || transaction.transaction_type === 'receivable') {
    return transaction.value;
  }
  return -transaction.value;
}

/** Data (AAAA-MM-DD) de um instante ISO ou de uma data civil. */
function datePart(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.slice(0, 10);
}

export interface AccountBalanceBreakdown {
  /** Saldo atual: inicial + entradas pagas − saídas pagas. */
  currentBalance: number;
  /** Parte do saldo que é dinheiro próprio (inclui o saldo inicial). */
  ownBalance: number;
  /** Parte do saldo que é dinheiro de terceiros em trânsito. */
  thirdPartyBalance: number;
}

/**
 * Saldo de uma conta: saldo inicial + movimentações 'paid'.
 * O saldo inicial é considerado dinheiro próprio (ver cabeçalho).
 */
export function computeAccountBalance(
  initialBalance: number,
  transactions: Array<Pick<FinancialTransaction, 'transaction_type' | 'money_type' | 'value' | 'status'>>,
): AccountBalanceBreakdown {
  const paid = transactions.filter((tx) => tx.status === 'paid');
  const ownPaid = paid.filter((tx) => tx.money_type === 'own');
  const thirdPartyPaid = paid.filter((tx) => tx.money_type === 'third_party');
  const ownBalance = roundMoney(initialBalance + sum(ownPaid.map(signedValue)));
  const thirdPartyBalance = roundMoney(sum(thirdPartyPaid.map(signedValue)));
  return {
    currentBalance: roundMoney(ownBalance + thirdPartyBalance),
    ownBalance,
    thirdPartyBalance,
  };
}

/**
 * Fluxo de caixa de um período [startDate, endDate] (datas civis
 * AAAA-MM-DD, inclusivas). Apenas movimentações 'paid' com paid_at dentro
 * do período. O dinheiro de terceiros se separa do próprio em todo
 * momento.
 */
export function computeCashFlow(
  transactions: Array<
    Pick<FinancialTransaction, 'transaction_type' | 'money_type' | 'value' | 'status' | 'paid_at'>
  >,
  startDate: string,
  endDate: string,
): CashFlow {
  const inPeriod = transactions.filter((tx) => {
    if (tx.status !== 'paid') return false;
    const paidDate = datePart(tx.paid_at);
    if (!paidDate) return false;
    return paidDate >= startDate && paidDate <= endDate;
  });

  const ownIncome = sum(
    inPeriod
      .filter((tx) => tx.money_type === 'own' && tx.transaction_type === 'income')
      .map((tx) => tx.value),
  );
  const ownExpense = sum(
    inPeriod
      .filter((tx) => tx.money_type === 'own' && tx.transaction_type === 'expense')
      .map((tx) => tx.value),
  );
  const thirdPartyIn = sum(
    inPeriod
      .filter(
        (tx) =>
          tx.money_type === 'third_party' &&
          (tx.transaction_type === 'receivable' || tx.transaction_type === 'income'),
      )
      .map((tx) => tx.value),
  );
  const thirdPartyOut = sum(
    inPeriod
      .filter(
        (tx) =>
          tx.money_type === 'third_party' &&
          (tx.transaction_type === 'payable' || tx.transaction_type === 'expense'),
      )
      .map((tx) => tx.value),
  );

  const netOwn = roundMoney(ownIncome - ownExpense);
  const netThirdParty = roundMoney(thirdPartyIn - thirdPartyOut);
  return {
    startDate,
    endDate,
    ownIncome,
    ownExpense,
    thirdPartyIn,
    thirdPartyOut,
    netOwn,
    netThirdParty,
    netTotal: roundMoney(netOwn + netThirdParty),
    movementCount: inPeriod.length,
  };
}

/** Campos do resumo mensal derivado (monthly_results) para um mês AAAA-MM. */
export type MonthlyResultTotals = Pick<
  MonthlyResult,
  'total_income' | 'total_expense' | 'total_third_party_in' | 'total_third_party_out' | 'net_result'
>;

/**
 * Totais do resumo mensal de um mês (AAAA-MM), com a mesma
 * definição que computeCashFlow mas limitada a esse mês. O
 * resultado próprio nunca inclui dinheiro de terceiros.
 */
export function computeMonthlyResult(
  transactions: Array<
    Pick<FinancialTransaction, 'transaction_type' | 'money_type' | 'value' | 'status' | 'paid_at'>
  >,
  referenceMonth: string,
): MonthlyResultTotals {
  const [year, month] = referenceMonth.split('-');
  const startDate = `${year}-${month}-01`;
  const lastDay = new Date(Number(year), Number(month), 0).getDate();
  const endDate = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
  const flow = computeCashFlow(transactions, startDate, endDate);
  return {
    total_income: flow.ownIncome,
    total_expense: flow.ownExpense,
    total_third_party_in: flow.thirdPartyIn,
    total_third_party_out: flow.thirdPartyOut,
    net_result: flow.netOwn,
  };
}

/**
 * Está vencido esta movimentação? O status guardado 'overdue' manda;
 * se está pendente ou pago parcialmente e seu vencimento já passou,
 * também está vencido (vencimento derivado, não guardado).
 */
export function isOverdueTransaction(
  transaction: Pick<FinancialTransaction, 'status' | 'due_date'>,
  today: string = new Date().toISOString().slice(0, 10),
): boolean {
  if (transaction.status === 'overdue') return true;
  if (transaction.status !== 'pending' && transaction.status !== 'partially_paid') return false;
  if (!transaction.due_date) return false;
  return transaction.due_date < today;
}

/** Dias de atraso do vencimento até hoje (0 se não venceu). */
export function daysOverdue(
  dueDate: string | null | undefined,
  today: string = new Date().toISOString().slice(0, 10),
): number {
  if (!dueDate) return 0;
  const start = new Date(`${dueDate}T00:00:00Z`).getTime();
  const end = new Date(`${today}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((end - start) / (24 * 60 * 60 * 1000)));
}
