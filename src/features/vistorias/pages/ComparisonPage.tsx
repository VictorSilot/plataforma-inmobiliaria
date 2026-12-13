import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Table, TableCell, TableRow, Textarea } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { formatDateTime } from '@/lib/utils';
import { getInspectionWithItems, updateItemComparisonNote } from '../services/inspections';
import { compareInspections, COMPARISON_STATUS_LABELS, type ComparisonRow } from '../services/comparison';
import { ITEM_CONDITION_LABELS } from '../types';

/**
 * Comparador entrada/saída (Etapa 8).
 *
 * Mostra item por item o estado na entrada e na saída e marca
 * as diferenças. A comparação só registra fatos: não conclui se
 * uma diferença é desgaste normal, dano preexistente ou dano posterior
 * e não avalia danos em dinheiro. Cada diferença pode ser anotada com uma
 * nota de revisão humana (p. ex. "desgaste normal"), que só uma pessoa
 * escreve.
 */

const rowBadge: Record<ComparisonRow['status'], 'success' | 'danger' | 'warning' | 'info'> = {
  same: 'success',
  changed: 'danger',
  only_entry: 'warning',
  only_exit: 'info',
};

function DifferenceNoteEditor({
  row,
  companyId,
  onSaved,
}: {
  row: ComparisonRow;
  companyId: string;
  onSaved: () => void;
}) {
  const [note, setNote] = useState(row.comparisonNote ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!row.exitItemId) return null;
  return (
    <div className="mt-2">
      <Field
        label="Nota de revisão (critério humano)"
        hint="P. ex. desgaste normal ou dano posterior. A plataforma nunca classifica uma diferença sozinha."
        error={error ?? undefined}
      >
        <Textarea
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Classificação humana desta diferença"
        />
      </Field>
      <Button
        size="sm"
        variant="secondary"
        disabled={saving || note.trim() === (row.comparisonNote ?? '')}
        onClick={async () => {
          setError(null);
          setSaving(true);
          try {
            await updateItemComparisonNote(companyId, row.exitItemId as string, note.trim() || null);
            onSaved();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível salvar a nota.');
          } finally {
            setSaving(false);
          }
        }}
      >
        Salvar nota
      </Button>
    </div>
  );
}

export function ComparisonPage() {
  const { companyId } = useCurrentCompany();
  const { entryId, exitId } = useParams<{ entryId: string; exitId: string }>();
  const queryClient = useQueryClient();

  const entryQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', entryId],
    queryFn: () => getInspectionWithItems(companyId as string, entryId as string),
    enabled: Boolean(companyId && entryId),
  });
  const exitQuery = useQuery({
    queryKey: ['company', companyId, 'inspection', exitId],
    queryFn: () => getInspectionWithItems(companyId as string, exitId as string),
    enabled: Boolean(companyId && exitId),
  });

  const entry = entryQuery.data ?? null;
  const exit = exitQuery.data ?? null;

  const summary = useMemo(
    () => (entry && exit ? compareInspections(entry.items, exit.items) : null),
    [entry, exit],
  );

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'inspection', exitId] });
  }

  if (entryQuery.isLoading || exitQuery.isLoading) {
    return <p className="text-slate-600">Carregando vistorias…</p>;
  }
  if (!entry || !exit || !summary) {
    return (
      <Alert variant="error">
        Não se encontraram as duas vistorias (entrada e saída) ou não pertencem a esta empresa.
      </Alert>
    );
  }
  if (entry.type !== 'entry' || exit.type !== 'exit') {
    return (
      <Alert variant="error">
        A comparação precisa de uma vistoria de entrada e uma de saída, nessa ordem.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Comparação entrada / saída</h1>
            <p className="text-slate-600">
              Entrada: {formatDateTime(entry.inspection_date)} · Salida: {formatDateTime(exit.inspection_date)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/vistorias/${exit.id}/informe`}>
              <Button variant="secondary">Relatório em PDF</Button>
            </Link>
            <Link to={`/vistorias/${exit.id}`}>
              <Button variant="secondary">Ver vistoria de saída</Button>
            </Link>
          </div>
        </div>

        <Card>
          <CardHeader
            title={`${summary.total} item(ns) comparados — ${summary.changed} diferença(s)`}
            subtitle={`Sem alteração: ${summary.same} · Só na entrada: ${summary.onlyEntry} · Só na saída: ${summary.onlyExit}. A comparação registra fatos; a classificação de cada diferença (desgaste normal, dano preexistente ou dano posterior) exige revisão humana.`}
          />
          <CardBody>
            {summary.hasUnreviewedDifferences && (
              <Alert variant="warning">
                Há diferenças sem nota de revisão humana. Anote cada uma abaixo antes de
                fechar a vistoria de saída.
              </Alert>
            )}
            <Table
              headers={['Ambiente / Elemento', 'Entrada', 'Saída', 'Resultado', '']}
              emptyMessage="Não há itens para comparar."
            >
              {summary.rows.map((row) => (
                <TableRow key={`${row.room}|||${row.element}`}>
                  <TableCell>
                    <div className="font-medium">{row.room}</div>
                    <div className="text-xs text-slate-500">{row.element}</div>
                    {row.exitDescription && (
                      <div className="mt-1 text-xs text-slate-600">En la salida: {row.exitDescription}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.entryCondition ? ITEM_CONDITION_LABELS[row.entryCondition] : '—'}
                    {row.entryDescription && row.entryCondition && (
                      <div className="text-xs text-slate-500">{row.entryDescription}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.exitCondition ? ITEM_CONDITION_LABELS[row.exitCondition] : '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={rowBadge[row.status]}>{COMPARISON_STATUS_LABELS[row.status]}</Badge>
                    {row.comparisonNote && (
                      <div className="mt-1 text-xs text-slate-600">
                        Nota: {row.comparisonNote}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.status !== 'same' && (
                      <DifferenceNoteEditor row={row} companyId={companyId as string} onSaved={refresh} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
