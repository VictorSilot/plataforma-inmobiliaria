import type {
  ReimbursementAgreement,
  RepairItem,
  RepairPayment,
  RepairProject,
  RepairTotals,
} from '../types';

/**
 * Totais de uma reparação/investimento (Etapa 9) — funções puras, sem
 * Supabase. Todos os totais são calculados a partir dos registros reais
 * do projeto; nenhum é um valor salvo à mão.
 *
 * Definições (documentadas, sem regras financeiras inventadas):
 *
 * - Investimento inicial: o valor estimado do projeto
 *   (`estimated_value`). Se o projeto não tem estimado, a soma dos
 *   itens. Se também não há itens, 0.
 * - Gastos adicionais: o pago acima do investimento inicial
 *   (sobrecusto). 0 quando o pago não supera o estimado.
 * - Total investido: investimento inicial + gastos adicionais. É igual
 *   ao valor pago quando ele supera o estimado; caso contrário
 *   é o estimado (o investimento comprometido).
 * - Reembolsado: soma de `reimbursed_value` dos acordos do
 *   projeto.
 * - Saldo pendente: total investido − reembolsado (nunca negativo;
 *   a base e o serviço impedem reembolsar mais que o investido).
 * - Data prevista de recuperação: a data mais próxima entre os
 *   acordos ativos com data informada; null se não há nenhum.
 *
 * Dinheiro com 2 decimais, arredondamento "meio para cima" (mesmo
 * critério que alquileres/services/money.ts). Nunca float sem
 * arredondar para exibir ou persistir.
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
