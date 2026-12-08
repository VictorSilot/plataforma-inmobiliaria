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
 * Datos del PTAM (Etapa 10).
 *
 * Reúne todo lo que el PTAM necesita —evaluación, inmueble, solicitante,
 * evaluador, comparables con fuentes, memoria de cálculo y aprobación—
 * en una sola estructura, usada igual por la vista previa (PtamPage) y
 * por el PDF (services/ptamPdf.ts). Así la vista previa y el PDF nunca
 * divergen: muestran los mismos datos.
 *
 * REGLA: el PTAM es BORRADOR mientras `approved_at` sea NULL. Esta
 * estructura lo expresa con `status: 'draft' | 'approved'` y el PDF y
 * la vista previa lo muestran tal cual. Nada aquí convierte un
 * borrador en final.
 */

export interface PtamComparableRow {
  comparable: Comparable;
  /** Línea de memoria de cálculo de este comparable, si existe. */
  item: ValuationItem | null;
  /** Ajuste en R$ de la línea (null si no hay línea guardada). */
  adjustmentAmount: number | null;
  /** Valor ajustado de la línea (null si no hay línea guardada). */
  adjustedValue: number | null;
}

export interface PtamData {
  valuation: ValuationWithRelations;
  status: PtamStatus;
  isApproved: boolean;
  photos: ValuationPropertyPhoto[];
  rows: PtamComparableRow[];
  /** Suma de los valores ajustados guardados (null si no hay cálculo). */
  totalAdjusted: number | null;
  /** Promedio de los valores ajustados guardados (null si no hay cálculo). */
  averageAdjusted: number | null;
  /** Valor concluido formateado, o '—' si no hay. */
  conclusionFormatted: string;
}

/** Carga todos los datos del PTAM de una evaluación. */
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
