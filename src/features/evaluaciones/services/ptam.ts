import { formatBRL } from '@/lib/utils';
import type {
  Comparable,
  PtamStatus,
  ValuationItem,
  ValuationPropertyPhoto,
  ValuationWithRelations,
} from '../types';
import { isPtamApproved, ptamStatus } from '../types';
import { getValuation, getValuationCalculation } from './valuations';
import { listPropertyPhotos } from './lookups';

/**
 * Dados do PTAM (Etapa 10).
 *
 * Reúne tudo o que o PTAM precisa —avaliação, imóvel, solicitante,
 * avaliador, comparáveis com fontes, memória de cálculo e aprovação—
 * em uma única estrutura, usada igualmente pela pré-visualização (PtamPage) e
 * pelo PDF (services/ptamPdf.ts). Assim a pré-visualização e o PDF nunca
 * divergem: mostram os mesmos dados.
 *
 * REGRA: o PTAM é RASCUNHO enquanto `approved_at` seja NULL. Esta
 * estrutura o expressa com `status: 'draft' | 'approved'` e o PDF e
 * a pré-visualização o mostram tal como está. Nada aqui converte um
 * rascunho em final.
 */

export interface PtamComparableRow {
  comparable: Comparable;
  /** Linha de memória de cálculo deste comparável, se existe. */
  item: ValuationItem | null;
  /** Ajuste em R$ da linha (null se não há linha salva). */
  adjustmentAmount: number | null;
  /** Valor ajustado da linha (null se não há linha salva). */
  adjustedValue: number | null;
}

export interface PtamData {
  valuation: ValuationWithRelations;
  status: PtamStatus;
  isApproved: boolean;
  photos: ValuationPropertyPhoto[];
  rows: PtamComparableRow[];
  /** Soma dos valores ajustados salvos (null se não há cálculo). */
  totalAdjusted: number | null;
  /** Média dos valores ajustados salvos (null se não há cálculo). */
  averageAdjusted: number | null;
  /** Valor concluído formatado, ou '—' se não há. */
  conclusionFormatted: string;
}

/** Carrega todos os dados do PTAM de uma avaliação. */
export async function loadPtamData(
  companyId: string,
  valuationId: string,
): Promise<PtamData | null> {
  const valuation = await getValuation(companyId, valuationId);
  if (!valuation) return null;

  const [{ comparables, items }, photos] = await Promise.all([
    getValuationCalculation(companyId, valuationId),
    valuation.property_id ? listPropertyPhotos(companyId, valuation.property_id) : Promise.resolve([]),
  ]);

  const itemByComparable = new Map(
    items.map((item) => [item.comparable_id, item]),
  );
  const rows: PtamComparableRow[] = comparables.map((comparable) => {
    const item = itemByComparable.get(comparable.id) ?? null;
    return {
      comparable,
      item,
      adjustmentAmount:
        item && item.adjusted_value !== null ? item.adjusted_value - comparable.value : null,
      adjustedValue: item?.adjusted_value ?? null,
    };
  });

  const adjustedValues = rows
    .map((row) => row.adjustedValue)
    .filter((value): value is number => value !== null);
  const totalAdjusted =
    adjustedValues.length > 0
      ? adjustedValues.reduce((sum, value) => sum + value, 0)
      : null;
  const averageAdjusted =
    totalAdjusted !== null && adjustedValues.length > 0
      ? Math.round((totalAdjusted / adjustedValues.length + Number.EPSILON) * 100) / 100
      : null;

  return {
    valuation,
    status: ptamStatus(valuation),
    isApproved: isPtamApproved(valuation),
    photos,
    rows,
    totalAdjusted,
    averageAdjusted,
    conclusionFormatted:
      valuation.conclusion_value !== null ? formatBRL(valuation.conclusion_value) : '—',
  };
}
