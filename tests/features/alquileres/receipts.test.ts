import { describe, expect, it } from 'vitest';
import { buildReceiptBreakdown } from '@/features/alquileres/services/money';
import { buildReceiptPdf } from '@/features/alquileres/services/receipts';

/**
 * Recibo en PDF (Etapa 7): el desglose se verifica en money.test.ts;
 * aquí se verifica que el PDF se genera con pdf-lib y que el desglose
 * que alimenta al PDF es el del seed 007 (diciembre, con mora).
 */

const DECEMBER_BREAKDOWN = buildReceiptBreakdown({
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

describe('buildReceiptPdf (pdf-lib, Etapa 7)', () => {
  it('genera un PDF válido (cabecera %PDF) con el desglose del seed', async () => {
    const bytes = await buildReceiptPdf(DECEMBER_BREAKDOWN, 'Inmobiliaria Demo (DATOS DE PRUEBA)');
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(500);
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });

  it('el desglose del PDF es el verificado a mano del seed 007', () => {
    expect(DECEMBER_BREAKDOWN).toMatchObject({
      originalValue: 2000,
      fineValue: 40,
      interestValue: 6.67,
      totalDue: 2046.67,
      totalPaid: 2046.67,
      pendingBalance: 0,
    });
  });

  it('genera el PDF también sin regla de mora (recibo de enero, a tiempo)', async () => {
    const january = buildReceiptBreakdown({
      receiptNumber: 'REC-2026-0001',
      referenceMonth: '2026-01',
      tenantName: 'João Inquilino de Prueba',
      propertyTitle: 'Casa de prueba en alquiler',
      charge: {
        expectedValue: 2000,
        fineValue: 0,
        interestValue: 0,
        correctionValue: 0,
        discountValue: 0,
        paidValue: 2000,
        dueDate: '2026-01-10',
      },
      paymentValue: 2000,
      paidAt: '2026-01-09T12:00:00.000Z',
      late: { daysLate: 0, fineValue: 0, interestValue: 0, hasLateRule: true },
    });
    const bytes = await buildReceiptPdf(january, 'Inmobiliaria Demo (DATOS DE PRUEBA)');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(january.totalDue).toBe(2000);
    expect(january.pendingBalance).toBe(0);
  });
});
