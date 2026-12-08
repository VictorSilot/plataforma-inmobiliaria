import type { CashFlow, FinancialTransaction, MonthlyResult } from '../types';

/**
 * Matemática financiera (Etapa 12) — funciones puras, sin Supabase.
 *
 * Reglas que se aplican aquí (y solo aquí), todas derivadas del modelo
 * §1.4 y §14 — ninguna es una regla financiera inventada:
 *
 * - Dinero con 2 decimales, redondeo "medio hacia arriba" (mismo
 *   criterio que alquileres/services/money.ts y
 *   reparaciones/services/totals.ts). Nunca float sin redondear para
 *   exhibir o persistir.
 * - Solo los movimientos con status 'paid' mueven caja. Un movimiento
 *   'pending' o 'partially_paid' es una cuenta por cobrar/pagar, no
 *   dinero en caja: el modelo no guarda el importe parcialmente
 *   pagado (no hay columna paid_value en financial_transactions), así
 *   que no se puede saber cuánto de un 'partially_paid' ya entró.
 * - Signo: 'income' y 'receivable' suman; 'expense' y 'payable'
 *   restan. Un 'receivable' pagado es dinero que entró (p. ej. un
 *   cobro de alquiler); un 'payable' pagado es dinero que salió
 *   (p. ej. un repasse al propietario).
 * - Dinero propio vs. de terceros: money_type 'own' es de la empresa;
 *   'third_party' es dinero de clientes/propietarios en tránsito
 *   (p. ej. el alquiler cobrado antes del repasse). El saldo inicial
 *   de una cuenta se considera dinero propio: es el saldo de la
 *   empresa al empezar a usar el sistema; el dinero de terceros solo
 *   entra por movimientos registrados.
 * - Resultado mensual propio (monthly_results.net_result):
 *   total_income − total_expense, solo dinero propio pagado. El
 *   dinero de terceros se informa aparte (total_third_party_in/out)
 *   y NUNCA forma parte del resultado propio.
 * - Vencido: un movimiento está vencido cuando su status guardado es
 *   'overdue', o cuando está 'pending'/'partially_paid' y su
 *   due_date ya pasó (comparada con la fecha de hoy, sin hora).
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sum(values: Array<number | null | undefined>): number {
  return roundMoney(values.reduce<number>((acc, value) => acc + (value ?? 0), 0));
}

/** Valor con signo de caja: entradas positivas, salidas negativas. */
export function signedValue(
  transaction: Pick<FinancialTransaction, 'transaction_type' | 'value'>,
): number {
  if (transaction.transaction_type === 'income' || transaction.transaction_type === 'receivable') {
    return transaction.value;
  }
  return -transaction.value;
}

/** Fecha (AAAA-MM-DD) de un instante ISO o de una fecha civil. */
function datePart(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.slice(0, 10);
}

export interface AccountBalanceBreakdown {
  /** Saldo actual: inicial + entradas pagadas − salidas pagadas. */
  currentBalance: number;
  /** Parte del saldo que es dinero propio (incluye el saldo inicial). */
  ownBalance: number;
  /** Parte del saldo que es dinero de terceros en tránsito. */
  thirdPartyBalance: number;
}

/**
 * Saldo de una cuenta: saldo inicial + movimientos 'paid'.
 * El saldo inicial se considera dinero propio (ver encabezado).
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
 * Flujo de caja de un período [startDate, endDate] (fechas civiles
 * AAAA-MM-DD, inclusivas). Solo movimientos 'paid' con paid_at dentro
 * del período. El dinero de terceros se separa del propio en todo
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

/** Campos del resumen mensual derivado (monthly_results) para un mes AAAA-MM. */
export type MonthlyResultTotals = Pick<
  MonthlyResult,
  'total_income' | 'total_expense' | 'total_third_party_in' | 'total_third_party_out' | 'net_result'
>;

/**
 * Totales del resumen mensual de un mes (AAAA-MM), con la misma
 * definición que computeCashFlow pero limitada a ese mes. El
 * resultado propio nunca incluye dinero de terceros.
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
 * ¿Está vencido este movimiento? El status guardado 'overdue' manda;
 * si está pendiente o pagado parcialmente y su vencimiento ya pasó,
 * también está vencido (vencimiento derivado, no guardado).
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

/** Días de atraso desde el vencimiento hasta hoy (0 si no venció). */
export function daysOverdue(
  dueDate: string | null | undefined,
  today: string = new Date().toISOString().slice(0, 10),
): number {
  if (!dueDate) return 0;
  const start = new Date(`${dueDate}T00:00:00Z`).getTime();
  const end = new Date(`${today}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((end - start) / (24 * 60 * 60 * 1000)));
}
