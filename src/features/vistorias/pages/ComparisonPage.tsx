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
 * Comparador entrada/salida (Etapa 8).
 *
 * Muestra ítem por ítem el estado en la entrada y en la salida y marca
 * las diferencias. La comparación solo registra hechos: no concluye si
 * una diferencia es desgaste normal, daño preexistente o daño posterior
 * y no valora daños en dinero. Cada diferencia se puede anotar con una
 * nota de revisión humana (p. ej. "desgaste normal"), que solo escribe
 * una persona.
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
        label="Nota de revisión (criterio humano)"
        hint="P. ej. desgaste normal o daño posterior. La plataforma nunca clasifica una diferencia sola."
        error={error ?? undefined}
      >
        <Textarea
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Clasificación humana de esta diferencia"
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
            setError(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
          } finally {
            setSaving(false);
          }
        }}
      >
        Guardar nota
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
    return <p className="text-slate-600">Cargando vistorias…</p>;
  }
  if (!entry || !exit || !summary) {
    return (
      <Alert variant="error">
        No se encontraron las dos vistorias (entrada y salida) o no pertenecen a esta empresa.
      </Alert>
    );
  }
  if (entry.type !== 'entry' || exit.type !== 'exit') {
    return (
      <Alert variant="error">
        La comparación necesita una vistoria de entrada y una de salida, en ese orden.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Comparación entrada / salida</h1>
            <p className="text-slate-600">
              Entrada: {formatDateTime(entry.inspection_date)} · Salida: {formatDateTime(exit.inspection_date)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/vistorias/${exit.id}/informe`}>
              <Button variant="secondary">Informe en PDF</Button>
            </Link>
            <Link to={`/vistorias/${exit.id}`}>
              <Button variant="secondary">Ver vistoria de salida</Button>
            </Link>
          </div>
        </div>

        <Card>
          <CardHeader
            title={`${summary.total} ítem(es) comparados — ${summary.changed} diferencia(s)`}
            subtitle={`Sin cambio: ${summary.same} · Solo en la entrada: ${summary.onlyEntry} · Solo en la salida: ${summary.onlyExit}. La comparación registra hechos; la clasificación de cada diferencia (desgaste normal, daño preexistente o daño posterior) exige revisión humana.`}
          />
          <CardBody>
            {summary.hasUnreviewedDifferences && (
              <Alert variant="warning">
                Hay diferencias sin nota de revisión humana. Anota cada una abajo antes de
                cerrar la vistoria de salida.
              </Alert>
            )}
            <Table
              headers={['Ambiente / Elemento', 'Entrada', 'Salida', 'Resultado', '']}
              emptyMessage="No hay ítems para comparar."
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
