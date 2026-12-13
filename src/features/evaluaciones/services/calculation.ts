/**
 * Cálculo do valor estimado de uma avaliação (Etapa 10).
 *
 * MÓDULO PURO E ISOLADO: não importa Supabase, não lê a base de dados
 * e não tem efeitos colaterais. Toda a lógica de cálculo vive aqui
 * e só aqui, para que o método possa ser substituído quando Victor
 * confirme o seu (decisão 10 do plano, PENDENTE).
 *
 * MÉTODO PROVISÓRIO (sem ponderação inventada): o valor estimado
 * é a MÉDIA SIMPLES dos valores ajustados dos comparáveis.
 * Cada comparável fornece:
 *   valor ajustado = valor do comparável + ajuste em R$ (escrito pelo
 *   avaliador; positivo ou negativo, 0 = sem ajuste)
 *   fator = valor ajustado / valor (1,0000 = sem ajuste; é salvo
 *   com 4 decimais em valuation_items.fator, segundo o modelo §12.3)
 *   valor estimado = média dos valores ajustados.
 *
 * REGRAS:
 * - Um comparável SEM FONTE não pode ser usado no cálculo. A base
 *   já o impede (comparáveis.source é NOT NULL), mas esta função
 *   volta a verificar e rejeita o cálculo: nunca se calcula um
 *   estimado com dados sem origem.
 * - Sem comparáveis não há estimado: a função lança um erro claro.
 * - O arredondamento é a 2 decimais (centavos de real), metade para
 *   acima (Math.round), aplicado só ao resultado final e a cada
 *   valor ajustado, não aos passos intermediários.
 */

import type { ComparableSource } from '../types';

/** O mínimo que o cálculo precisa de um comparável. */
export interface ComparableForCalculation {
  id: string;
  /** Valor do comparável em R$. */
  value: number;
  /** Fonte registrada do comparável. Sem fonte não há cálculo. */
  source: ComparableSource | null | undefined;
  /** Ajuste em R$ introducido pelo avaliador (0 = sem ajuste). */
  adjustmentAmount?: number;
  /** Motivo do ajuste, em palavras do avaliador. */
  adjustmentReason?: string;
}

/** Uma linha da memória de cálculo. */
export interface CalculationLine {
  comparableId: string;
  value: number;
  adjustmentAmount: number;
  adjustmentReason: string | null;
  adjustedValue: number;
  /** Fator derivado: adjustedValue / value, com 4 decimais. */
  factor: number;
}

export interface CalculationResult {
  lines: CalculationLine[];
  /** Soma dos valores ajustados. */
  totalAdjusted: number;
  /** Valor estimado: média simples dos valores ajustados. */
  estimate: number;
  /** Número de comparáveis usados. */
  count: number;
}

/** Arredonda um valor monetário a 2 decimais (metade para cima). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Arredonda um fator de ajuste a 4 decimais. */
export function roundFactor(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/** Comparáveis da lista que não têm fonte registrada. */
export function comparablesWithoutSource(
  comparables: ComparableForCalculation[],
): ComparableForCalculation[] {
  return comparables.filter((comparable) => !comparable.source);
}

/**
 * Calcula o valor estimado a partir dos comparáveis.
 *
 * Lança um erro se a lista está vazia ou se algum comparável não
 * tem fonte registrada. A mensagem nomeia os comparáveis
 * bloqueados para que a interface possa mostrá-los.
 */
export function calculateEstimate(comparables: ComparableForCalculation[]): CalculationResult {
  if (comparables.length === 0) {
    throw new Error('Não há comparáveis para calcular o valor estimado.');
  }
  const withoutSource = comparablesWithoutSource(comparables);
  if (withoutSource.length > 0) {
    throw new Error(
      `Não é possível calcular o valor estimado: ${withoutSource.length} comparável(is) sem fonte registrada. ` +
        'Cada comparável precisa de uma fonte (portal, base interna, registro, corretor ou outra) antes de entrar no cálculo.',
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
 * Valor por m² de um comparável, quando há área para calculá-lo.
 * Usa a área construída se existe; se não, a área total. Retorna
 * null sem área ou sem valor. Nunca inventa um valor por m².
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
