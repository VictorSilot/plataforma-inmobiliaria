import { formatBRL } from '@/lib/utils';
import type { CalculationResult } from '../services/calculation';
import { COMPARABLE_SOURCE_LABELS, type Comparable } from '../types';
import { Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';

/**
 * Memória de cálculo (Etapa 10).
 *
 * Mostra a transparência completa do cálculo: cada comparável, seu
 * valor, seu ajuste, seu valor ajustado e a média que dá o valor
 * estimado. É usado igualmente na ficha da avaliação e na
 * pré-visualização do PTAM.
 */

export interface CalculationMemoryProps {
  /** Comparáveis usados no cálculo (na ordem das linhas). */
  comparables: Comparable[];
  /** Resultado do cálculo (vivo ou salvo). */
  result: CalculationResult | null;
  /** Texto baixo a tabela, se houver. */
  note?: string;
}

export function CalculationMemory({ comparables, result, note }: CalculationMemoryProps) {
  const comparableById = new Map(comparables.map((c) => [c.id, c]));

  return (
    <Card>
      <CardHeader
        title="Memória de cálculo"
        subtitle="Média simples dos valores ajustados dos comparáveis. Cada linha mostra seu valor, seu ajuste e seu resultado."
      />
      <CardBody>
        {!result || result.lines.length === 0 ? (
          <p className="text-sm text-slate-600">
            Ainda não há um cálculo salvo. Ajuste os comparáveis e salve o cálculo para ver a
            memória completa.
          </p>
        ) : (
          <>
            <Table headers={['Comparável', 'Valor', 'Ajuste', 'Valor ajustado', 'Fator']}>
              {result.lines.map((line) => {
                const comparable = comparableById.get(line.comparableId);
                return (
                  <TableRow key={line.comparableId}>
                    <TableCell>
                      <span className="font-medium text-slate-900">
                        {comparable?.address_neighborhood ?? 'Comparável'}
                        {comparable?.address_city ? ` · ${comparable.address_city}` : ''}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {comparable ? COMPARABLE_SOURCE_LABELS[comparable.source] : 'Sem fonte'}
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
                <span className="text-slate-600">Soma de valores ajustados</span>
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
