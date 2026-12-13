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
 * Matemática de locações (Etapa 7) — funções puras.
 *
 * Os valores de referência são os do seed 007, verificados manualmente:
 * aluguel R$ 2.000,00; multa 2 %; juros 1 % mensais; comissão 10 %;
 * despesas R$ 50,00.
 */

describe('roundMoney', () => {
  it('arredonda para 2 casas decimais', () => {
    expect(roundMoney(6.6667)).toBe(6.67);
    expect(roundMoney(2000)).toBe(2000);
    expect(roundMoney(0.005)).toBe(0.01);
  });
});

describe('computeLateCharges (mora do próprio contrato)', () => {
  it('calcula multa e juros do seed 007: 10 dias de atraso sobre R$ 2.000,00', () => {
    // Multa: 2.000,00 × 2 % = 40,00.
    // Juros: 2.000,00 × 1 % × 10/30 = 6,6667 → 6,67.
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: 2,
      interestPercentMonthly: 1,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 40, interestValue: 6.67, hasLateRule: true });
  });

  it('sem regra de mora configurada não calcula multa nem juros', () => {
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: null,
      interestPercentMonthly: null,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 0, interestValue: 0, hasLateRule: false });
  });

  it('com apenas multa configurada calcula apenas a multa', () => {
    const late = computeLateCharges(2000, '2025-12-10', '2025-12-20', {
      finePercent: 2,
      interestPercentMonthly: null,
    });
    expect(late).toEqual({ daysLate: 10, fineValue: 40, interestValue: 0, hasLateRule: true });
  });

  it('em dia não há multa nem juros mesmo que haja regra', () => {
    const late = computeLateCharges(2000, '2026-01-10', '2026-01-09', {
      finePercent: 2,
      interestPercentMonthly: 1,
    });
    expect(late.daysLate).toBe(0);
    expect(late.fineValue).toBe(0);
    expect(late.interestValue).toBe(0);
  });

  it('os juros são proporcionais aos dias (15 dias = metade do mês)', () => {
    const late = computeLateCharges(2000, '2026-01-10', '2026-01-25', {
      finePercent: null,
      interestPercentMonthly: 1,
    });
    // 2.000,00 × 1 % × 15/30 = 10,00.
    expect(late).toEqual({ daysLate: 15, fineValue: 0, interestValue: 10, hasLateRule: true });
  });
});

describe('computeChargeTotalDue / computeChargePending', () => {
  it('total da cobrança de dezembro do seed: 2.000,00 + 40,00 + 6,67 = 2.046,67', () => {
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

  it('pendente 0 quando o total com mora foi pago', () => {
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

  it('pagamento parcial de fevereiro do seed: pendente R$ 1.000,00', () => {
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

  it('o desconto autorizado reduz o total a pagar', () => {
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

describe('chargeDisplayStatus (calendário de vencimentos)', () => {
  const base = {
    expectedValue: 2000,
    fineValue: 0,
    interestValue: 0,
    correctionValue: 0,
    discountValue: 0,
    paidValue: 0,
  };
  const today = new Date('2026-03-15T12:00:00.000Z');

  it('pago', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'paid', dueDate: '2026-03-10', paidValue: 2000 }, today),
    ).toBe('paid');
  });

  it('vencido sem pagar', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'overdue', dueDate: '2026-03-10' }, today),
    ).toBe('overdue');
  });

  it('vence em breve (pendente, dentro do mês)', () => {
    expect(
      chargeDisplayStatus({ ...base, status: 'pending', dueDate: '2026-03-20' }, today),
    ).toBe('due_soon');
  });

  it('parcial (pago em parte e ainda não vencido)', () => {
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

describe('computeSettlement (repasse ao proprietário)', () => {
  it('repasse de janeiro do seed: 2.000,00 − 200,00 − 50,00 = 1.750,00', () => {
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

  it('sem comissão configurada a comissão é 0 e o líquido é pago − despesas', () => {
    const settlement = computeSettlement({
      tenantPaidValue: 2000,
      commissionPercent: null,
      expensesValue: 50,
    });
    expect(settlement.commissionValue).toBe(0);
    expect(settlement.netValue).toBe(1950);
    expect(settlement.hasCommissionRule).toBe(false);
  });

  it('sem despesas o líquido é pago − comissão', () => {
    const settlement = computeSettlement({
      tenantPaidValue: 2000,
      commissionPercent: 10,
      expensesValue: 0,
    });
    expect(settlement.netValue).toBe(1800);
  });
});

describe('computeCommission (regra configurada)', () => {
  it('comissão do seed: base 2.000,00 × 10 % = 200,00', () => {
    expect(computeCommission(2000, { percent: 10, minValue: null, maxValue: null })).toBe(200);
  });

  it('o piso da regra limita por baixo', () => {
    expect(computeCommission(1000, { percent: 10, minValue: 300, maxValue: null })).toBe(300);
  });

  it('o teto da regra limita por cima', () => {
    expect(computeCommission(5000, { percent: 10, minValue: null, maxValue: 150 })).toBe(150);
  });
});

describe('isDuplicatePayment (detecção de duplicidades)', () => {
  const existing = [
    { rental_contract_id: 'rental-1', value: 2000, paid_at: '2026-01-09T12:00:00.000Z' },
  ];

  it('detecta mesma locação + valor + data', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 2000, paidDate: '2026-01-09' }),
    ).toBe(true);
  });

  it('outra data não é duplicidade', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 2000, paidDate: '2026-01-10' }),
    ).toBe(false);
  });

  it('outro valor não é duplicidade', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-1', value: 1000, paidDate: '2026-01-09' }),
    ).toBe(false);
  });

  it('outra locação não é duplicidade', () => {
    expect(
      isDuplicatePayment(existing, { rentalContractId: 'rental-2', value: 2000, paidDate: '2026-01-09' }),
    ).toBe(false);
  });
});

describe('classifyPayment', () => {
  it('antecipado (antes do vencimento)', () => {
    expect(classifyPayment(2000, 2000, '2026-01-10', '2026-01-09')).toBe('advance');
  });

  it('atrasado (depois do vencimento)', () => {
    expect(classifyPayment(2046.67, 2046.67, '2025-12-10', '2025-12-20')).toBe('late');
  });

  it('completo (cobre o total no dia do vencimento)', () => {
    expect(classifyPayment(2000, 2000, '2026-02-10', '2026-02-10')).toBe('full');
  });

  it('parcial (não cobre o total)', () => {
    expect(classifyPayment(1000, 2000, '2026-02-10', '2026-02-10')).toBe('partial');
  });
});

describe('buildReceiptBreakdown (detalhamento do recibo)', () => {
  it('recibo de dezembro do seed: detalhamento completo com mora', () => {
    const breakdown = buildReceiptBreakdown({
      receiptNumber: 'REC-2025-0001',
      referenceMonth: '2025-12',
      tenantName: 'João Locatário de Teste',
      propertyTitle: 'Casa de teste em locação',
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

  it('recibo sem regra de mora: sem multa nem juros e saldo conforme o pago', () => {
    const breakdown = buildReceiptBreakdown({
      receiptNumber: 'REC-2026-0002',
      referenceMonth: '2026-02',
      tenantName: 'João Locatário de Teste',
      propertyTitle: 'Casa de teste em locação',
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
