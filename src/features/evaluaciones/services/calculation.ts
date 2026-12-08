/**
 * Cálculo del valor estimado de una evaluación (Etapa 10).
 *
 * MÓDULO PURO Y AISLADO: no importa Supabase, no lee la base de datos
 * y no tiene efectos secundarios. Toda la lógica de cálculo vive aquí
 * y solo aquí, para que el método pueda sustituirse cuando Victor
 * confirme el suyo (decisión 10 del plan, PENDIENTE).
 *
 * MÉTODO PROVISIONAL (sin ponderación inventada): el valor estimado
 * es el PROMEDIO SIMPLE de los valores ajustados de los comparables.
 * Cada comparable aporta:
 *   valor ajustado = valor del comparable + ajuste en R$ (lo escribe
 *   el evaluador; positivo o negativo, 0 = sin ajuste)
 *   factor = valor ajustado / valor (1,0000 = sin ajuste; se guarda
 *   con 4 decimales en valuation_items.factor, según el modelo §12.3)
 *   valor estimado = promedio de los valores ajustados.
 *
 * REGLAS:
 * - Un comparable SIN FUENTE no puede usarse en el cálculo. La base
 *   ya lo impide (comparables.source es NOT NULL), pero esta función
 *   lo vuelve a comprobar y rechaza el cálculo: nunca se calcula un
 *   estimado con datos sin origen.
 * - Sin comparables no hay estimado: la función lanza un error claro.
 * - El redondeo es a 2 decimales (centavos de real), mitad hacia
 *   arriba (Math.round), aplicado solo al resultado final y a cada
 *   valor ajustado, no a los pasos intermedios.
 */

import type { ComparableSource } from '../types';

/** Lo mínimo que el cálculo necesita de un comparable. */
export interface ComparableForCalculation {
  id: string;
  /** Valor del comparable en R$. */
  value: number;
  /** Fuente registrada del comparable. Sin fuente no hay cálculo. */
  source: ComparableSource | null | undefined;
  /** Ajuste en R$ introducido por el evaluador (0 = sin ajuste). */
  adjustmentAmount?: number;
  /** Motivo del ajuste, en palabras del evaluador. */
  adjustmentReason?: string;
}

/** Una línea de la memoria de cálculo. */
export interface CalculationLine {
  comparableId: string;
  value: number;
  adjustmentAmount: number;
  adjustmentReason: string | null;
  adjustedValue: number;
  /** Factor derivado: adjustedValue / value, con 4 decimales. */
  factor: number;
}

export interface CalculationResult {
  lines: CalculationLine[];
  /** Suma de los valores ajustados. */
  totalAdjusted: number;
  /** Valor estimado: promedio simple de los valores ajustados. */
  estimate: number;
  /** Número de comparables usados. */
  count: number;
}

/** Redondea un valor monetario a 2 decimales (mitad hacia arriba). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Redondea un factor de ajuste a 4 decimales. */
export function roundFactor(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/** Comparables de la lista que no tienen fuente registrada. */
export function comparablesWithoutSource(
  comparables: ComparableForCalculation[],
): ComparableForCalculation[] {
  return comparables.filter((comparable) => !comparable.source);
}

/**
 * Calcula el valor estimado a partir de los comparables.
 *
 * Lanza un Error si la lista está vacía o si algún comparable no
 * tiene fuente registrada. El mensaje nombra los comparables
 * bloqueados para que la interfaz pueda mostrarlos.
 */
export function calculateEstimate(comparables: ComparableForCalculation[]): CalculationResult {
  if (comparables.length === 0) {
    throw new Error('No hay comparables para calcular el valor estimado.');
  }
  const withoutSource = comparablesWithoutSource(comparables);
  if (withoutSource.length > 0) {
    throw new Error(
      `No se puede calcular el valor estimado: ${withoutSource.length} comparable(s) sin fuente registrada. ` +
        'Cada comparable necesita una fuente (portal, base interna, registro, corretor u otra) antes de entrar en el cálculo.',
    );
  }

  const lines: CalculationLine[] = comparables.map((comparable) => {
    const adjustmentAmount = roundMoney(comparable.adjustmentAmount ?? 0);
    const adjustedValue = roundMoney(comparable.value + adjustmentAmount);
    return {
      comparableId: comparable.id,
      value: roundMoney(comparable.value),
      adjustmentAmount,
      adjustmentReason: comparable.adjustmentReason?.trim() || null,
      adjustedValue,
      factor: roundFactor(adjustedValue / comparable.value),
    };
  });

  const totalAdjusted = roundMoney(lines.reduce((sum, line) => sum + line.adjustedValue, 0));
  const estimate = roundMoney(totalAdjusted / lines.length);

  return { lines, totalAdjusted, estimate, count: lines.length };
}

/**
 * Valor por m² de un comparable, cuando hay área para calcularlo.
 * Usa el área construida si existe; si no, el área total. Devuelve
 * null sin área o sin valor. Nunca inventa un valor por m².
 */
export function valuePerM2(
  value: number | null | undefined,
  builtAreaM2: number | null | undefined,
  totalAreaM2: number | null | undefined,
): number | null {
  const area = builtAreaM2 ?? totalAreaM2;
  if (value === null || value === undefined || !area || area <= 0) return null;
  return roundMoney(value / area);
}
