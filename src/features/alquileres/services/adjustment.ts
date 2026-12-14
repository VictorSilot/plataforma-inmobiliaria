import { roundMoney } from './money';

/** Reajuste de locação (Evolução §15): simulação antes de aplicar.
 * O índice acumulado (IPCA/IGP-M/outro) é informado pelo usuário a partir
 * da fonte oficial (IBGE/FGV) — o sistema nunca inventa o valor. */
export interface AdjustmentSimulation {
  currentValue: number;
  indexPercent: number;
  newValue: number;
  difference: number;
}
export function simulateAdjustment(currentValue: number, indexPercent: number): AdjustmentSimulation {
  const newValue = roundMoney(currentValue * (1 + indexPercent / 100));
  return { currentValue, indexPercent, newValue, difference: roundMoney(newValue - currentValue) };
}
/** Alertas de vencimento 30/15/7 dias (§16). */
export function expiryAlertBucket(endDate: string, today = new Date()): 30 | 15 | 7 | null {
  const end = new Date(`${endDate}T12:00:00`);
  const days = Math.ceil((end.getTime() - today.getTime()) / 86400000);
  if (days < 0) return null;
  if (days <= 7) return 7;
  if (days <= 15) return 15;
  if (days <= 30) return 30;
  return null;
}
export const OFFICIAL_INDEX_SOURCES = [
  { index: 'IPCA', source: 'IBGE', url: 'https://www.ibge.gov.br/explica/inflacao.php' },
  { index: 'IGP-M', source: 'FGV IBRE', url: 'https://portalibre.fgv.br/igp' },
] as const;
