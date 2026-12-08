import { describe, expect, it } from 'vitest';
import {
  calculateEstimate,
  comparablesWithoutSource,
  roundFactor,
  roundMoney,
  valuePerM2,
  type ComparableForCalculation,
} from '../../../src/features/evaluaciones/services/calculation';

/**
 * Matemática del cálculo del valor estimado (Etapa 10).
 *
 * Valores de prueba con la cuenta hecha a mano (los mismos del seed
 * seed_010_evaluaciones.sql, para que el seed y la prueba se verifiquen
 * mutuamente):
 *   C1: 430.000 + 10.000 = 440.000
 *   C2: 470.000 - 15.000 = 455.000
 *   C3: 460.000 + 5.000 = 465.000
 *   Suma: 440.000 + 455.000 + 465.000 = 1.360.000
 *   Promedio: 1.360.000 / 3 = 453.333,3333... -> R$ 453.333,33
 */

const SEED_COMPARABLES: ComparableForCalculation[] = [
  { id: 'c1', value: 430000, source: 'portal', adjustmentAmount: 10000, adjustmentReason: 'Reforma en la cocina' },
  { id: 'c2', value: 470000, source: 'internal', adjustmentAmount: -15000, adjustmentReason: 'Estado regular' },
  { id: 'c3', value: 460000, source: 'broker', adjustmentAmount: 5000, adjustmentReason: 'Varanda gourmet' },
];

describe('calculateEstimate', () => {
  it('calcula el promedio simple de los valores ajustados (verificado a mano)', () => {
    const result = calculateEstimate(SEED_COMPARABLES);

    expect(result.count).toBe(3);
    expect(result.lines).toHaveLength(3);
    expect(result.lines[0]).toEqual({
      comparableId: 'c1',
      value: 430000,
      adjustmentAmount: 10000,
      adjustmentReason: 'Reforma en la cocina',
      adjustedValue: 440000,
      factor: 1.0233,
    });
    expect(result.lines[1].adjustedValue).toBe(455000);
    expect(result.lines[1].factor).toBe(0.9681);
    expect(result.lines[2].adjustedValue).toBe(465000);
    expect(result.lines[2].factor).toBe(1.0109);
    expect(result.totalAdjusted).toBe(1360000);
    // 1.360.000 / 3 = 453.333,3333... -> 453.333,33
    expect(result.estimate).toBe(453333.33);
  });

  it('sin ajuste, el valor ajustado es el valor y el factor es 1', () => {
    const result = calculateEstimate([
      { id: 'a', value: 500000, source: 'registry' },
      { id: 'b', value: 600000, source: 'portal', adjustmentAmount: 0 },
    ]);
    expect(result.lines[0].adjustedValue).toBe(500000);
    expect(result.lines[0].factor).toBe(1);
    expect(result.lines[1].adjustedValue).toBe(600000);
    expect(result.estimate).toBe(550000);
  });

  it('un solo comparable: el estimado es su valor ajustado', () => {
    const result = calculateEstimate([
      { id: 'a', value: 300000, source: 'internal', adjustmentAmount: -20000 },
    ]);
    expect(result.estimate).toBe(280000);
    expect(result.count).toBe(1);
  });

  it('rechaza el cálculo si algún comparable no tiene fuente registrada', () => {
    expect(() =>
      calculateEstimate([
        { id: 'a', value: 430000, source: 'portal', adjustmentAmount: 10000 },
        { id: 'b', value: 470000, source: null },
      ]),
    ).toThrow(/sin fuente/);
    expect(() =>
      calculateEstimate([{ id: 'b', value: 470000, source: undefined }]),
    ).toThrow(/sin fuente/);
  });

  it('rechaza el cálculo sin comparables', () => {
    expect(() => calculateEstimate([])).toThrow(/No hay comparables/);
  });

  it('redondea a centavos con mitad hacia arriba en valores exactos', () => {
    // 0,125 es exacto en binario: 0,125 -> 0,13.
    expect(roundMoney(0.125)).toBe(0.13);
    expect(roundMoney(100.004)).toBe(100);
    const result = calculateEstimate([
      { id: 'a', value: 100, source: 'portal', adjustmentAmount: 0.125 },
    ]);
    expect(result.lines[0].adjustedValue).toBe(100.13);
  });
});

describe('comparablesWithoutSource', () => {
  it('devuelve solo los comparables sin fuente', () => {
    const blocked = comparablesWithoutSource([
      { id: 'a', value: 1, source: 'portal' },
      { id: 'b', value: 2, source: null },
      { id: 'c', value: 3, source: undefined },
    ]);
    expect(blocked.map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('devuelve una lista vacía cuando todos tienen fuente', () => {
    expect(comparablesWithoutSource(SEED_COMPARABLES)).toEqual([]);
  });
});

describe('roundFactor', () => {
  it('redondea el factor a 4 decimales', () => {
    // 440000 / 430000 = 1,0232558... -> 1,0233
    expect(roundFactor(440000 / 430000)).toBe(1.0233);
    // 455000 / 470000 = 0,9680851... -> 0,9681
    expect(roundFactor(455000 / 470000)).toBe(0.9681);
    // 465000 / 460000 = 1,0108695... -> 1,0109
    expect(roundFactor(465000 / 460000)).toBe(1.0109);
    expect(roundFactor(1)).toBe(1);
  });
});

describe('valuePerM2', () => {
  it('usa el área construida cuando existe', () => {
    // 430000 / 70 = 6.142,857... -> 6.142,86
    expect(valuePerM2(430000, 70, 80)).toBe(6142.86);
  });

  it('usa el área total si no hay construida', () => {
    expect(valuePerM2(360000, null, 120)).toBe(3000);
  });

  it('devuelve null sin área o sin valor', () => {
    expect(valuePerM2(430000, null, null)).toBeNull();
    expect(valuePerM2(null, 70, 80)).toBeNull();
    expect(valuePerM2(430000, 0, 0)).toBeNull();
  });
});
