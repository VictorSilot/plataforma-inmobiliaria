import type {
  ReimbursementAgreement,
  RepairItem,
  RepairPayment,
  RepairProject,
  RepairTotals,
} from '../types';

/**
 * Totales de una reparación/inversión (Etapa 9) — funciones puras, sin
 * Supabase. Todos los totales se calculan desde los registros reales
 * del proyecto; ninguno es un valor guardado a mano.
 *
 * Definiciones (documentadas, sin reglas financieras inventadas):
 *
 * - Inversión inicial: el valor estimado del proyecto
 *   (`estimated_value`). Si el proyecto no tiene estimado, la suma de
 *   los ítems. Si tampoco hay ítems, 0.
 * - Gastos adicionales: lo pagado por encima de la inversión inicial
 *   (sobrecosto). 0 cuando lo pagado no supera el estimado.
 * - Total invertido: inversión inicial + gastos adicionales. Es igual
 *   a lo pagado cuando lo pagado supera el estimado; en caso contrario
 *   es el estimado (la inversión comprometida).
 * - Reembolsado: suma de `reimbursed_value` de los acuerdos del
 *   proyecto.
 * - Saldo pendiente: total invertido − reembolsado (nunca negativo;
 *   la base y el servicio impiden reembolsar más que lo invertido).
 * - Fecha prevista de recuperación: la fecha más próxima entre los
 *   acuerdos activos con fecha informada; null si no hay ninguno.
 *
 * Dinero con 2 decimales, redondeo "medio hacia arriba" (mismo
 * criterio que alquileres/services/money.ts). Nunca float sin
 * redondear para exhibir o persistir.
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sum(values: Array<number | null | undefined>): number {
  return roundMoney(values.reduce<number>((acc, value) => acc + (value ?? 0), 0));
}

export function computeRepairTotals(
  project: Pick<RepairProject, 'estimated_value'>,
  items: Array<Pick<RepairItem, 'total_value'>>,
  payments: Array<Pick<RepairPayment, 'value'>>,
  agreements: Array<
    Pick<ReimbursementAgreement, 'reimbursed_value' | 'expected_recovery_date' | 'status'>
  >,
): RepairTotals {
  const itemsTotal = sum(items.map((item) => item.total_value));
  const initialInvestment = roundMoney(
    project.estimated_value ?? (itemsTotal > 0 ? itemsTotal : 0),
  );
  const totalPaid = sum(payments.map((payment) => payment.value));
  const additionalExpenses = roundMoney(Math.max(0, totalPaid - initialInvestment));
  const totalInvested = roundMoney(initialInvestment + additionalExpenses);
  const reimbursedValue = sum(agreements.map((agreement) => agreement.reimbursed_value));
  const pendingBalance = roundMoney(Math.max(0, totalInvested - reimbursedValue));

  const recoveryDates = agreements
    .filter((agreement) => agreement.status === 'active' && agreement.expected_recovery_date)
    .map((agreement) => agreement.expected_recovery_date as string)
    .sort();
  const expectedRecoveryDate = recoveryDates.length > 0 ? recoveryDates[0] : null;

  return {
    initialInvestment,
    additionalExpenses,
    totalInvested,
    totalPaid,
    reimbursedValue,
    pendingBalance,
    expectedRecoveryDate,
  };
}
