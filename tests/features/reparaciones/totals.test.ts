import { describe, expect, it } from 'vitest';
import { computeRepairTotals } from '@/features/reparaciones/services/totals';

/**
 * Matemática de totais (Etapa 9) com os números redondos do seed
 * seed_009_reparaciones.sql:
 *   estimado R$ 1.000,00 · itens 800 + 400 = 1.200 · pagamento 1.200 ·
 *   reembolsado 500 · saldo 700 · recuperação 2026-06-30.
 */

describe('computeRepairTotals', () => {
  it('calcula os totais do seed: inicial 1000, adicionais 200, investido 1200, reembolsado 500, saldo 700', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [{ total_value: 800 }, { total_value: 400 }],
      [{ value: 1200 }],
      [{ reimbursed_value: 500, expected_recovery_date: '2026-06-30', status: 'active' }],
    );
    expect(totals.initialInvestment).toBe(1000);
    expect(totals.additionalExpenses).toBe(200);
    expect(totals.totalInvested).toBe(1200);
    expect(totals.totalPaid).toBe(1200);
    expect(totals.reimbursedValue).toBe(500);
    expect(totals.pendingBalance).toBe(700);
    expect(totals.expectedRecoveryDate).toBe('2026-06-30');
  });

  it('investido − reembolsado = pendente (identidade do seed)', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [{ total_value: 800 }, { total_value: 400 }],
      [{ value: 1200 }],
      [{ reimbursed_value: 500, expected_recovery_date: '2026-06-30', status: 'active' }],
    );
    expect(totals.totalInvested - totals.reimbursedValue).toBe(totals.pendingBalance);
  });

  it('sem sobrecusto: pago abaixo do estimado não gera gastos adicionais', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [{ total_value: 1000 }],
      [{ value: 800 }],
      [],
    );
    expect(totals.additionalExpenses).toBe(0);
    expect(totals.totalInvested).toBe(1000);
    expect(totals.totalPaid).toBe(800);
    expect(totals.pendingBalance).toBe(1000);
    expect(totals.expectedRecoveryDate).toBeNull();
  });

  it('sem estimado: o investimento inicial é a soma dos itens', () => {
    const totals = computeRepairTotals(
      { estimated_value: null },
      [{ total_value: 300 }, { total_value: 200 }],
      [{ value: 500 }],
      [],
    );
    expect(totals.initialInvestment).toBe(500);
    expect(totals.additionalExpenses).toBe(0);
    expect(totals.totalInvested).toBe(500);
  });

  it('sem estimado nem itens: tudo em zero', () => {
    const totals = computeRepairTotals({ estimated_value: null }, [], [], []);
    expect(totals.initialInvestment).toBe(0);
    expect(totals.totalInvested).toBe(0);
    expect(totals.pendingBalance).toBe(0);
  });

  it('a data prevista é a mais próxima entre os acordos ativos', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [],
      [{ value: 1000 }],
      [
        { reimbursed_value: 0, expected_recovery_date: '2026-09-30', status: 'active' },
        { reimbursed_value: 0, expected_recovery_date: '2026-06-30', status: 'active' },
        {
          reimbursed_value: 1000,
          expected_recovery_date: '2026-01-15',
          status: 'fully_reimbursed',
        },
      ],
    );
    expect(totals.expectedRecoveryDate).toBe('2026-06-30');
  });

  it('o saldo pendente nunca é negativo embora o reembolso iguale o investido', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [],
      [{ value: 1000 }],
      [{ reimbursed_value: 1000, expected_recovery_date: null, status: 'fully_reimbursed' }],
    );
    expect(totals.pendingBalance).toBe(0);
  });
});
