import { describe, expect, it } from 'vitest';
import { computeRepairTotals } from '@/features/reparaciones/services/totals';

/**
 * Matemática de totales (Etapa 9) con los números redondos del seed
 * seed_009_reparaciones.sql:
 *   estimado R$ 1.000,00 · ítems 800 + 400 = 1.200 · pago 1.200 ·
 *   reembolsado 500 · saldo 700 · recuperación 2026-06-30.
 */

describe('computeRepairTotals', () => {
  it('calcula los totales del seed: inicial 1000, adicionales 200, invertido 1200, reembolsado 500, saldo 700', () => {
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

  it('invertido − reembolsado = pendiente (identidad del seed)', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [{ total_value: 800 }, { total_value: 400 }],
      [{ value: 1200 }],
      [{ reimbursed_value: 500, expected_recovery_date: '2026-06-30', status: 'active' }],
    );
    expect(totals.totalInvested - totals.reimbursedValue).toBe(totals.pendingBalance);
  });

  it('sin sobrecosto: pagado por debajo del estimado no genera gastos adicionales', () => {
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

  it('sin estimado: la inversión inicial es la suma de los ítems', () => {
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

  it('sin estimado ni ítems: todo en cero', () => {
    const totals = computeRepairTotals({ estimated_value: null }, [], [], []);
    expect(totals.initialInvestment).toBe(0);
    expect(totals.totalInvested).toBe(0);
    expect(totals.pendingBalance).toBe(0);
  });

  it('la fecha prevista es la más próxima entre los acuerdos activos', () => {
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

  it('el saldo pendiente nunca es negativo aunque el reembolso iguale lo invertido', () => {
    const totals = computeRepairTotals(
      { estimated_value: 1000 },
      [],
      [{ value: 1000 }],
      [{ reimbursed_value: 1000, expected_recovery_date: null, status: 'fully_reimbursed' }],
    );
    expect(totals.pendingBalance).toBe(0);
  });
});
