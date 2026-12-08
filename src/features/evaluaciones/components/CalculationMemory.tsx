import { formatBRL } from '@/lib/utils';
import type { CalculationResult } from '../services/calculation';
import { COMPARABLE_SOURCE_LABELS, type Comparable } from '../types';
import { Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';

/**
 * Memoria de cálculo (Etapa 10).
 *
 * Muestra la transparencia completa del cálculo: cada comparable, su
 * valor, su ajuste, su valor ajustado y el promedio que da el valor
 * estimado. Se usa igual en la ficha de la evaluación y en la vista
 * previa del PTAM.
 */

export interface CalculationMemoryProps {
  /** Comparables usados en el cálculo (en el orden de las líneas). */
  comparables: Comparable[];
  /** Resultado del cálculo (vivo o guardado). */
  result: CalculationResult | null;
  /** Texto bajo la tabla, si lo hay. */
  note?: string;
}

export function CalculationMemory({ comparables, result, note }: CalculationMemoryProps) {
  const comparableById = new Map(comparables.map((c) => [c.id, c]));

  return (
    <Card>
      <CardHeader
        title="Memoria de cálculo"
        subtitle="Promedio simple de los valores ajustados de los comparables. Cada línea muestra su valor, su ajuste y su resultado."
      />
      <CardBody>
        {!result || result.lines.length === 0 ? (
          <p className="text-sm text-slate-600">
            Todavía no hay un cálculo guardado. Ajusta los comparables y guarda el cálculo para ver la
            memoria completa.
          </p>
        ) : (
          <>
            <Table headers={['Comparable', 'Valor', 'Ajuste', 'Valor ajustado', 'Factor']}>
              {result.lines.map((line) => {
                const comparable = comparableById.get(line.comparableId);
                return (
                  <TableRow key={line.comparableId}>
                    <TableCell>
                      <span className="font-medium text-slate-900">
                        {comparable?.address_neighborhood ?? 'Comparable'}
                        {comparable?.address_city ? ` · ${comparable.address_city}` : ''}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {comparable ? COMPARABLE_SOURCE_LABELS[comparable.source] : 'Sin fuente'}
                        {line.adjustmentReason ? ` · ${line.adjustmentReason}` : ''}
                      </span>
                    </TableCell>
                    <TableCell>{formatBRL(line.value)}</TableCell>
                    <TableCell>
                      {line.adjustmentAmount === 0 ? '—' : formatBRL(line.adjustmentAmount)}
                    </TableCell>
                    <TableCell>{formatBRL(line.adjustedValue)}</TableCell>
                    <TableCell>{line.factor.toFixed(4).replace('.', ',')}</TableCell>
                  </TableRow>
                );
              })}
            </Table>
            <div className="mt-4 space-y-1 border-t border-slate-200 pt-4 text-sm">
              <p className="flex justify-between">
                <span className="text-slate-600">Suma de valores ajustados</span>
                <span className="font-medium text-slate-900">{formatBRL(result.totalAdjusted)}</span>
              </p>
              <p className="flex justify-between text-base">
                <span className="font-medium text-slate-900">
                  Valor estimado (promedio de {result.count} comparables ajustados)
                </span>
                <span className="font-bold text-emerald-800">{formatBRL(result.estimate)}</span>
              </p>
            </div>
          </>
        )}
        {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
      </CardBody>
    </Card>
  );
}
