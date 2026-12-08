import { describe, expect, it } from 'vitest';
import {
  buildReceiptBreakdown,
  chargeDisplayStatus,
  classifyPayment,
  computeChargePending,
  computeChargeTotalDue,
  computeCommission,
  computeLateCharges,
  computeSettlement,
  isDuplicatePayment,
  roundMoney,
} from '@/features/alquileres/services/money';

/**
 * Matemática de alquileres (Etapa 7) — funciones puras.
 *
 * Los valores de referencia son los del seed 007, verificados a mano:
 * alquiler R$ 2.000,00; multa 2 %; interés 1 % mensual; comisión 10 %;
 * gastos R$ 50,00.
 */

describe('roundMoney', () => {
  it('redondea a 2 decimales', () => {
    expect(roundMoney(6.6667)).toBe(6.67);
    expect(roundMoney(2000)).toBe(2000);
    expect(roundMoney(0.005)).toBe(0.01);
  });
});

describe('computeLateCharges (mora del propio contrato)', () => {
  it('calcula multa e interés del seed 007: 10 días de atraso sobre R$ 2.000,00', () => {
    // Multa: 2.000,00 × 2 % = 40,00.
    // Interés: 2.000,00 × 1 % × 10/30 = 6,6667 → 6,67.
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: 2,
      interestPercentMonthly: 1,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 40, interestValue: 6.67, hasLateRule: true });
  });

  it('sin regla de mora configurada no calcula multa ni interés', () => {
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: null,
      interestPercentMonthly: null,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 0, interestValue: 0, hasLateRule: false });
  });

  it('con solo multa configurada calcula solo la multa', () => {
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: 2,
      interestPercentMonthly: null,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 40, interestValue: 0, hasLateRule: true });
  });

  it('a tiempo no hay multa ni interés aunque haya regla', () => {
    const late = computeLateCharges(2000, '2026-01-10', '2026-01-09', {
      finePercent: 2,
      interestPercentMonthly: 1,
    });
    expect(late.daysLate).toBe(0);
    expect(late.fineValue).toBe(0);
    expect(late.interestValue).toBe(0);
  });

  it('el interés se prorratea por días (15 días = la mitad del mes)', () => {
    const late = computeLateCharges(2000, '2026-01-10', '2026-01-25', {
      finePercent: null,
      interestPercentMonthly: 1,
    });
    // 2.000,00 × 1 % × 15/30 = 10,00.
    expect(late).toEqual({ daysLate: 15, fineValue: 0, interestValue: 10, hasLateRule: true });
  });
});

describe('computeChargeTotalDue / computeChargePending', () => {
  it('total del cargo de diciembre del seed: 2.000,00 + 40,00 + 6,67 = 2.046,67', () => {
    const total = computeChargeTotalDue({
      expectedValue: 2000,
      fineValue: 40,
      interestValue: 6.67,
      correctionValue: 0,
      discountValue: 0,
      paidValue: 2046.67,
    });
    expect(total).toBe(2046.67);
  });

  it('pendiente 0 cuando se pagó el total con mora', () => {
    const pending = computeChargePending({
      expectedValue: 2000,
      fineValue: 40,
      interestValue: 6.67,
      correctionValue: 0,
      discountValue: 0,
      paidValue: 2046.67,
    });
    expect(pending).toBe(0);
  });

  it('pago parcial de febrero del seed: pendiente R$ 1.000,00', () => {
    const pending = computeChargePending({
      expectedValue: 2000,
      fineValue: 0,
      interestValue: 0,
      correctionValue: 0,
      discountValue: 0,
      paidValue: 1000,
    });
    expect(pending).toBe(1000);
  });

  it('el descuento autorizado reduce el total a pagar', () => {
    const total = computeChargeTotalDue({
      expectedValue: 2000,
      fineValue: 0,
      interestValue: 0,
      correctionValue: 0,
      discountValue: 100,
      paidValue: 0,
    });
    expect(total).toBe(1900);
  });
});

describe('chargeDisplayStatus (calendario de vencimientos)', () => {
  const base = {
    expectedValue: 2000,
    fineValue: 0,
    interestValue: 0,
    correctionValue: 0,
    discountValue: 0,
    paidValue: 0,
  };
  const today = new Date('2026-03-15T12:00:00.000Z');

  it('pagado', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'paid', dueDate: '2026-03-10', paidValue: 2000 }, today),
    ).toBe('paid');
  });

  it('vencido sin pagar', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'overdue', dueDate: '2026-03-10' }, today),
    ).toBe('overdue');
  });

  it('vence pronto (pendiente, dentro del mes)', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'pending', dueDate: '2026-03-20' }, today),
    ).toBe('due_soon');
  });

  it('parcial (pagado en parte y todavía no vencido)', () => {
    expect(
      chargeDisplayStatus(
        { ...base, status: 'partially_paid', dueDate: '2026-03-20', paidValue: 1000 },
        today,
      ),
    ).toBe('partial');
  });

  it('cancelado', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'cancelled', dueDate: '2026-03-10' }, today),
    ).toBe('cancelled');
  });
});

describe('computeSettlement (liquidación al propietario)', () => {
  it('liquidación de enero del seed: 2.000,00 − 200,00 − 50,00 = 1.750,00', () => {
    const settlement = computeSettlement({
      tenantPaidValue: 2000,
      commissionPercent: 10,
      expensesValue: 50,
    });
    expect(settlement).toEqual({
      tenantPaidValue: 2000,
      commissionValue: 200,
      expensesValue: 50,
      netValue: 1750,
      hasCommissionRule: true,
    });
  });

  it('sin comisión configurada la comisión es 0 y el neto es pagado − gastos', () => {
    const settlement = computeSettlement({
      tenantPaidValue: 2000,
      commissionPercent: null,
      expensesValue: 50,
    });
    expect(settlement.commissionValue).toBe(0);
    expect(settlement.netValue).toBe(1950);
    expect(settlement.hasCommissionRule).toBe(false);
  });

  it('sin gastos el neto es pagado − comisión', () => {
    const settlement = computeSettlement({
      tenantPaidValue: 2000,
      commissionPercent: 10,
      expensesValue: 0,
    });
    expect(settlement.netValue).toBe(1800);
  });
});

describe('computeCommission (regla configurada)', () => {
  it('comisión del seed: base 2.000,00 × 10 % = 200,00', () => {
    expect(computeCommission(2000, { percent: 10, minValue: null, maxValue: null })).toBe(200);
  });

  it('el piso de la regla limita por abajo', () => {
    expect(computeCommission(1000, { percent: 10, minValue: 300, maxValue: null })).toBe(300);
  });

  it('el techo de la regla limita por arriba', () => {
    expect(computeCommission(5000, { percent: 10, minValue: null, maxValue: 150 })).toBe(150);
  });
});

describe('isDuplicatePayment (detección de duplicados)', () => {
  const existing = [
    { rental_contract_id: 'rental-1', value: 2000, paid_at: '2026-01-09T12:00:00.000Z' },
  ];

  it('detecta mismo alquiler + valor + fecha', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 2000, paidDate: '2026-01-09' }),
    ).toBe(true);
  });

  it('otra fecha no es duplicado', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 2000, paidDate: '2026-01-10' }),
    ).toBe(false);
  });

  it('otro valor no es duplicado', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 1000, paidDate: '2026-01-09' }),
    ).toBe(false);
  });

  it('otro alquiler no es duplicado', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-2', value: 2000, paidDate: '2026-01-09' }),
    ).toBe(false);
  });
});

describe('classifyPayment', () => {
  it('adelantado (antes del vencimiento)', () => {
    expect(classifyPayment(2000, 2000, '2026-01-10', '2026-01-09')).toBe('advance');
  });

  it('atrasado (después del vencimiento)', () => {
    expect(classifyPayment(2046.67, 2046.67, '2025-12-10', '2025-12-20')).toBe('late');
  });

  it('completo (cubre el total el día del vencimiento)', () => {
    expect(classifyPayment(2000, 2000, '2026-02-10', '2026-02-10')).toBe('full');
  });

  it('parcial (no cubre el total)', () => {
    expect(classifyPayment(1000, 2000, '2026-02-10', '2026-02-10')).toBe('partial');
  });
});

describe('buildReceiptBreakdown (desglose del recibo)', () => {
  it('recibo de diciembre del seed: desglose completo con mora', () => {
    const breakdown = buildReceiptBreakdown({
      receiptNumber: 'REC-2025-0001',
      referenceMonth: '2025-12',
      tenantName: 'João Inquilino de Prueba',
      propertyTitle: 'Casa de prueba en alquiler',
      charge: {
        expectedValue: 2000,
        fineValue: 40,
        interestValue: 6.67,
        correctionValue: 0,
        discountValue: 0,
        paidValue: 2046.67,
        dueDate: '2025-12-10',
      },
      paymentValue: 2046.67,
      paidAt: '2025-12-20T12:00:00.000Z',
      late: { daysLate: 10, fineValue: 40, interestValue: 6.67, hasLateRule: true },
    });
    expect(breakdown).toMatchObject({
      originalValue: 2000,
      dueDate: '2025-12-10',
      daysLate: 10,
      fineValue: 40,
      interestValue: 6.67,
      totalDue: 2046.67,
      totalPaid: 2046.67,
      pendingBalance: 0,
      hasLateRule: true,
    });
  });

  it('recibo sin regla de mora: sin multa ni interés y saldo según lo pagado', () => {
    const breakdown = buildReceiptBreakdown({
      receiptNumber: 'REC-2026-0002',
      referenceMonth: '2026-02',
      tenantName: 'João Inquilino de Prueba',
      propertyTitle: 'Casa de prueba en alquiler',
      charge: {
        expectedValue: 2000,
        fineValue: 0,
        interestValue: 0,
        correctionValue: 0,
        discountValue: 0,
        paidValue: 1000,
        dueDate: '2026-02-10',
      },
      paymentValue: 1000,
      paidAt: '2026-02-10T12:00:00.000Z',
      late: { daysLate: 0, fineValue: 0, interestValue: 0, hasLateRule: false },
    });
    expect(breakdown.hasLateRule).toBe(false);
    expect(breakdown.totalDue).toBe(2000);
    expect(breakdown.pendingBalance).toBe(1000);
  });
});
