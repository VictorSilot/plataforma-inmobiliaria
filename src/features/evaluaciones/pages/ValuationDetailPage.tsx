import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasRole } from '@/lib/roles';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Input, Select, Table, TableCell, TableRow, Textarea } from '@/components/ui';
import { formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import {
  approveValuation,
  getValuation,
  getValuationCalculation,
  listValuationsByProperty,
  markValuationDelivered,
  saveCalculation,
  setValuationStatus,
  updateConclusion,
} from '../services/valuations';
import { linkComparableToValuation, listComparables, unlinkComparable } from '../services/comparables';
import { listPropertyPhotos } from '../services/lookups';
import { calculateEstimate, type CalculationResult } from '../services/calculation';
import { CalculationMemory } from '../components/CalculationMemory';
import {
  COMPARABLE_SOURCE_LABELS,
  PTAM_STATUS_LABELS,
  VALUATION_METHOD_LABELS,
  VALUATION_PROPERTY_CONDITION_LABELS,
  VALUATION_PROPERTY_TYPE_LABELS,
  VALUATION_PURPOSE_LABELS,
  VALUATION_STATUS_LABELS,
  isPtamApproved,
  type Comparable,
} from '../types';
import { conclusionSchema, type ConclusionFormValues } from '../validation';

/**
 * Ficha de una evaluación (Etapa 10).
 *
 * Reúne: datos del inmueble (con fotos), solicitante y evaluador,
 * comparables vinculados con sus ajustes, memoria de cálculo, valor
 * concluido, aprobación del PTAM, entrega e historial de evaluaciones
 * del mismo inmueble.
 *
 * El cálculo es transparente: el usuario escribe el ajuste en R$ y el
 * motivo de cada comparable, ve el estimado en vivo y lo guarda. Si
 * algún comparable no tiene fuente registrada, el cálculo se bloquea
 * y la pantalla dice cuál es (la base ya lo impide con NOT NULL; este
 * es el segundo cerrojo, en la aplicación).
 */

interface AdjustmentDraft {
  amount: number;
  reason: string;
}

/** Extrae el motivo del ajuste de la descripción guardada en valuation_items. */
function parseAdjustmentReason(description: string): string {
  const marker = 'Ajuste: ';
  const index = description.indexOf(marker);
  if (index === -1) return '';
  return description.slice(index + marker.length).replace(/\.$/, '').trim();
}

const statusBadge = {
  requested: 'default',
  in_progress: 'info',
  done: 'success',
  delivered: 'success',
  cancelled: 'danger',
} as const;

export function ValuationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const { profile, roleNames } = useCurrentUser();
  const queryClient = useQueryClient();

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [adjustments, setAdjustments] = useState<Record<string, AdjustmentDraft>>({});
  const [adjustmentsInitFor, setAdjustmentsInitFor] = useState<string | null>(null);
  const [libraryComparableId, setLibraryComparableId] = useState('');

  const canApprove = hasRole(roleNames, 'appraiser') || hasRole(roleNames, 'admin');

  const valuationQuery = useQuery({
    queryKey: ['company', companyId, 'valuation', id],
    queryFn: () => getValuation(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const valuation = valuationQuery.data ?? null;

  const calculationQuery = useQuery({
    queryKey: ['company', companyId, 'valuation', id, 'calculation'],
    queryFn: () => getValuationCalculation(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });
  const comparables = calculationQuery.data?.comparables ?? [];
  const items = calculationQuery.data?.items ?? [];

  const photosQuery = useQuery({
    queryKey: ['company', companyId, 'valuation', id, 'photos'],
    queryFn: () => listPropertyPhotos(companyId as string, valuation?.property_id as string),
    enabled: Boolean(companyId && valuation?.property_id),
  });
  const photos = photosQuery.data ?? [];

  const historyQuery = useQuery({
    queryKey: ['company', companyId, 'valuation', id, 'history'],
    queryFn: () => listValuationsByProperty(companyId as string, valuation?.property_id as string),
    enabled: Boolean(companyId && valuation?.property_id),
  });
  const history = (historyQuery.data ?? []).filter((v) => v.id !== id);

  const libraryQuery = useQuery({
    queryKey: ['company', companyId, 'comparables', 'library'],
    queryFn: () => listComparables(companyId as string, { libraryOnly: true }),
    enabled: Boolean(companyId),
  });
  const library = libraryQuery.data ?? [];

  // Inicializa los ajustes editables desde la memoria guardada.
  if (valuation && adjustmentsInitFor !== valuation.id && calculationQuery.data) {
    const initial: Record<string, AdjustmentDraft> = {};
    for (const item of items) {
      if (!item.comparable_id || item.adjusted_value === null) continue;
      const comparable = comparables.find((c) => c.id === item.comparable_id);
      if (!comparable) continue;
      initial[item.comparable_id] = {
        amount: Math.round((item.adjusted_value - comparable.value) * 100) / 100,
        reason: parseAdjustmentReason(item.description),
      };
    }
    setAdjustments(initial);
    setAdjustmentsInitFor(valuation.id);
  }

  // Estimado en vivo con los ajustes actuales (sin guardar).
  const liveResult: { result: CalculationResult | null; error: string | null } = useMemo(() => {
    if (comparables.length === 0) return { result: null, error: null };
    try {
      const result = calculateEstimate(
        comparables.map((comparable) => ({
          id: comparable.id,
          value: comparable.value,
          source: comparable.source,
          adjustmentAmount: adjustments[comparable.id]?.amount ?? 0,
          adjustmentReason: adjustments[comparable.id]?.reason ?? undefined,
        })),
      );
      return { result, error: null };
    } catch (error) {
      return { result: null, error: error instanceof Error ? error.message : 'No se pudo calcular.' };
    }
  }, [comparables, adjustments]);

  // Memoria guardada (la última calculada y persistida).
  const savedResult: CalculationResult | null = useMemo(() => {
    if (items.length === 0) return null;
    const comparableById = new Map(comparables.map((c) => [c.id, c]));
    const lines = items
      .filter((item) => item.adjusted_value !== null && item.comparable_id)
      .map((item) => {
        const comparable = comparableById.get(item.comparable_id as string);
        const value = comparable?.value ?? 0;
        return {
          comparableId: item.comparable_id as string,
          value,
          adjustmentAmount: Math.round(((item.adjusted_value as number) - value) * 100) / 100,
          adjustmentReason: parseAdjustmentReason(item.description) || null,
          adjustedValue: item.adjusted_value as number,
          factor: item.factor ?? 0,
        };
      });
    if (lines.length === 0) return null;
    const totalAdjusted = Math.round(lines.reduce((sum, line) => sum + line.adjustedValue, 0) * 100) / 100;
    return {
      lines,
      totalAdjusted,
      estimate: Math.round((totalAdjusted / lines.length + Number.EPSILON) * 100) / 100,
      count: lines.length,
    };
  }, [items, comparables]);

  const conclusionForm = useForm<ConclusionFormValues>({
    resolver: zodResolver(conclusionSchema),
    defaultValues: { conclusion_value: undefined, conclusion_notes: '' },
  });

  // Rellena el formulario del valor concluido cuando llega la evaluación.
  useEffect(() => {
    if (valuation) {
      conclusionForm.reset({
        conclusion_value: valuation.conclusion_value ?? undefined,
        conclusion_notes: valuation.conclusion_notes ?? '',
      });
    }
  }, [valuation, conclusionForm]);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'valuation', id] });
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'valuations'] });
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'comparables'] });
  }

  /**
   * Ejecuta una acción y muestra su aviso. La acción puede devolver
   * el aviso (cuando depende del resultado, como el estimado) o
   * dejárselo al parámetro `notice`.
   */
  async function runAction(action: () => Promise<string | void>, notice = '') {
    setActionError(null);
    setActionNotice(null);
    try {
      const actionNotice = await action();
      setActionNotice(actionNotice || notice);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo completar la acción.');
    }
  }

  async function onSaveCalculation() {
    if (!valuation || !companyId) return;
    await runAction(async () => {
      const result = await saveCalculation(
        companyId,
        valuation,
        comparables,
        comparables.map((comparable) => ({
          comparableId: comparable.id,
          adjustmentAmount: adjustments[comparable.id]?.amount ?? 0,
          adjustmentReason: adjustments[comparable.id]?.reason?.trim() || null,
        })),
      );
      return `Cálculo guardado. Valor estimado: ${formatBRL(result.estimate)}.`;
    });
  }

  async function onSaveConclusion(values: ConclusionFormValues) {
    if (!valuation) return;
    await runAction(async () => {
      await updateConclusion(valuation, values);
      return 'Valor concluido actualizado. Si la evaluación estaba aprobada, la aprobación se limpió y hay que volver a aprobar.';
    });
  }

  async function onApprove() {
    if (!valuation || !profile) return;
    await runAction(async () => {
      await approveValuation(valuation, profile.id);
    }, 'PTAM aprobado. Ya no es un borrador.');
  }

  async function onDeliver() {
    if (!valuation) return;
    await runAction(async () => {
      await markValuationDelivered(valuation);
    }, 'Evaluación marcada como entregada.');
  }

  async function onLinkLibrary() {
    if (!libraryComparableId) return;
    await runAction(async () => {
      await linkComparableToValuation(libraryComparableId, id as string);
      setLibraryComparableId('');
    }, 'Comparable de la biblioteca vinculado a la evaluación.');
  }

  async function onUnlink(comparable: Comparable) {
    await runAction(async () => {
      await unlinkComparable(comparable.id);
    }, 'Comparable desvinculado y devuelto a la biblioteca. Recalcula para actualizar el estimado.');
  }

  if (valuationQuery.isLoading || calculationQuery.isLoading) {
    return <p className="text-slate-600">Cargando…</p>;
  }

  if (!valuation) {
    return (
      <div className="space-y-4">
        <Alert variant="error">La evaluación no existe o no pertenece a esta empresa.</Alert>
        <Link to="/evaluaciones" className="text-emerald-700 hover:underline">
          Volver a evaluaciones
        </Link>
      </div>
    );
  }

  const approved = isPtamApproved(valuation);

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {valuation.property_title ?? 'Evaluación sin inmueble'}
            </h1>
            <p className="text-slate-600">
              {valuation.property_code ?? '—'} · Solicitada el {formatDate(valuation.requested_at)} ·{' '}
              {VALUATION_PURPOSE_LABELS[valuation.purpose]}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/evaluaciones/${valuation.id}/ptam`}>
              <Button variant="secondary">Ver PTAM</Button>
            </Link>
            <Link to="/evaluaciones">
              <Button variant="secondary">Volver</Button>
            </Link>
          </div>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}
        {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusBadge[valuation.status]}>{VALUATION_STATUS_LABELS[valuation.status]}</Badge>
          <Badge variant={approved ? 'success' : 'warning'}>
            {approved ? PTAM_STATUS_LABELS.approved : 'PTAM: Borrador'}
          </Badge>
          <span className="text-sm text-slate-600">
            {valuation.conclusion_value !== null
              ? `Valor concluido: ${formatBRL(valuation.conclusion_value)}`
              : 'Sin valor concluido todavía'}
          </span>
        </div>

        <Card>
          <CardHeader title="Inmueble evaluado" subtitle="Datos del inmueble, solicitante y evaluador." />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Inmueble</dt>
                <dd className="text-slate-900">
                  {valuation.property_title ?? 'Sin inmueble vinculado'} ({valuation.property_code ?? '—'})
                </dd>
                <dd className="text-slate-600">{valuation.property_address}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Características</dt>
                <dd className="text-slate-900">
                  {valuation.property_type ? VALUATION_PROPERTY_TYPE_LABELS[valuation.property_type] : '—'}
                  {valuation.property_condition
                    ? ` · ${VALUATION_PROPERTY_CONDITION_LABELS[valuation.property_condition]}`
                    : ''}
                </dd>
                <dd className="text-slate-600">
                  Área total: {valuation.property_total_area_m2 ?? '—'} m² · Construida:{' '}
                  {valuation.property_built_area_m2 ?? '—'} m² · Dormitorios:{' '}
                  {valuation.property_bedrooms ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Solicitante</dt>
                <dd className="text-slate-900">{valuation.requester_name}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Evaluador</dt>
                <dd className="text-slate-900">
                  {valuation.appraiser_name ?? 'Sin asignar'}
                  {valuation.appraiser_creci ? ` · CRECI ${valuation.appraiser_creci}` : ''}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Método</dt>
                <dd className="text-slate-900">{VALUATION_METHOD_LABELS[valuation.method]}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Datos de mercado</dt>
                <dd className="text-slate-900">
                  {valuation.market_data.indice_referencia ?? 'Sin índice de referencia'}
                </dd>
                <dd className="text-slate-600">
                  {valuation.market_data.fuente_datos_mercado ?? 'Sin fuente de datos de mercado'}
                </dd>
              </div>
            </dl>
            {photos.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Fotos del inmueble ({photos.length})
                </p>
                <ul className="space-y-1 text-sm text-slate-600">
                  {photos.map((photo) => (
                    <li key={photo.id}>
                      {photo.is_cover ? '★ ' : ''}
                      {photo.caption ?? photo.file_name ?? photo.storage_path}
                      {photo.storage_path.startsWith('pendiente/')
                        ? ' — pendiente de subir a Storage'
                        : ` — ${photo.storage_path}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {valuation.status === 'requested' && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    runAction(() => setValuationStatus(valuation.id, 'in_progress'), 'Evaluación en curso.')
                  }
                >
                  Iniciar evaluación
                </Button>
              )}
              {valuation.status !== 'cancelled' && valuation.status !== 'delivered' && (
                <Button
                  variant="danger"
                  onClick={() =>
                    runAction(() => setValuationStatus(valuation.id, 'cancelled'), 'Evaluación cancelada.')
                  }
                >
                  Cancelar evaluación
                </Button>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Comparables vinculados"
            subtitle="Cada comparable muestra su fuente. Sin fuente no entra en el cálculo: la pantalla lo bloquea."
          />
          <CardBody>
            {comparables.length === 0 ? (
              <p className="text-sm text-slate-600">
                Todavía no hay comparables vinculados. Añade uno de la biblioteca o crea uno nuevo.
              </p>
            ) : (
              <Table headers={['Comparable', 'Valor', 'Ajuste (R$)', 'Motivo del ajuste', 'Ajustado', '']}>
                {comparables.map((comparable) => {
                  const draft = adjustments[comparable.id] ?? { amount: 0, reason: '' };
                  const adjusted = Math.round((comparable.value + draft.amount) * 100) / 100;
                  return (
                    <TableRow key={comparable.id}>
                      <TableCell>
                        <span className="font-medium text-slate-900">
                          {comparable.address_neighborhood ?? 'Sin barrio'}
                          {comparable.address_city ? ` · ${comparable.address_city}` : ''}
                        </span>
                        <span className="block text-xs text-slate-500">
                          Fuente: {COMPARABLE_SOURCE_LABELS[comparable.source]}
                          {comparable.reference_date ? ` · ${formatDate(comparable.reference_date)}` : ''}
                        </span>
                      </TableCell>
                      <TableCell>{formatBRL(comparable.value)}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          value={draft.amount}
                          onChange={(event) =>
                            setAdjustments((prev) => ({
                              ...prev,
                              [comparable.id]: {
                                amount: Number(event.target.value) || 0,
                                reason: prev[comparable.id]?.reason ?? '',
                              },
                            }))
                          }
                          aria-label={`Ajuste del comparable ${comparable.address_neighborhood ?? ''}`}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={draft.reason}
                          placeholder="Motivo del ajuste"
                          onChange={(event) =>
                            setAdjustments((prev) => ({
                              ...prev,
                              [comparable.id]: {
                                amount: prev[comparable.id]?.amount ?? 0,
                                reason: event.target.value,
                              },
                            }))
                          }
                          aria-label={`Motivo del ajuste del comparable ${comparable.address_neighborhood ?? ''}`}
                        />
                      </TableCell>
                      <TableCell>{formatBRL(adjusted)}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" onClick={() => void onUnlink(comparable)}>
                          Desvincular
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </Table>
            )}
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <Field label="Añadir comparable de la biblioteca">
                  <Select value={libraryComparableId} onChange={(event) => setLibraryComparableId(event.target.value)}>
                    <option value="">Selecciona…</option>
                    {library.map((comparable) => (
                      <option key={comparable.id} value={comparable.id}>
                        {comparable.address_neighborhood ?? 'Sin barrio'} · {formatBRL(comparable.value)} ·{' '}
                        {COMPARABLE_SOURCE_LABELS[comparable.source]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Button variant="secondary" disabled={!libraryComparableId} onClick={() => void onLinkLibrary()}>
                Vincular
              </Button>
              <Link to={`/evaluaciones/comparables?valuation=${valuation.id}`}>
                <Button variant="secondary">Nuevo comparable</Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Cálculo del valor estimado"
            subtitle="Promedio simple de los valores ajustados. El método definitivo lo confirma Victor (decisión 10, pendiente)."
          />
          <CardBody>
            {liveResult.error && <Alert variant="error">{liveResult.error}</Alert>}
            {liveResult.result && (
              <div className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm">
                <p>
                  Valor estimado en vivo:{' '}
                  <strong className="text-emerald-800">{formatBRL(liveResult.result.estimate)}</strong>{' '}
                  (promedio de {liveResult.result.count} comparables ajustados)
                </p>
              </div>
            )}
            {comparables.length === 0 && (
              <p className="mb-4 text-sm text-slate-600">
                Añade al menos un comparable con fuente para calcular el valor estimado.
              </p>
            )}
            <Button
              disabled={comparables.length === 0 || Boolean(liveResult.error)}
              onClick={() => void onSaveCalculation()}
            >
              Guardar cálculo y fijar valor concluido
            </Button>
            <p className="mt-2 text-xs text-slate-500">
              Al guardar, el valor concluido queda igual al valor estimado y la evaluación pasa a
              &ldquo;Concluida&rdquo;. El evaluador puede ajustar después el valor concluido con su
              fundamentación.
            </p>
          </CardBody>
        </Card>

        <CalculationMemory
          comparables={comparables}
          result={savedResult}
          note="Memoria guardada del último cálculo. Si cambias los ajustes o los comparables, guarda el cálculo de nuevo para actualizarla."
        />

        <Card>
          <CardHeader
            title="Valor concluido y aprobación del PTAM"
            subtitle="El valor concluido es juicio del evaluador. El PTAM solo es final cuando un profesional lo aprueba."
          />
          <CardBody>
            <form
              onSubmit={conclusionForm.handleSubmit((values) => void onSaveConclusion(values))}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Valor concluido (R$) *" error={conclusionForm.formState.errors.conclusion_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...conclusionForm.register('conclusion_value', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Fundamentación" error={conclusionForm.formState.errors.conclusion_notes?.message}>
                  <Textarea {...conclusionForm.register('conclusion_notes')} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="secondary" loading={conclusionForm.formState.isSubmitting}>
                  Guardar valor concluido
                </Button>
                {canApprove && !approved && valuation.status === 'done' && (
                  <Button type="button" onClick={() => void onApprove()}>
                    Aprobar PTAM
                  </Button>
                )}
                {approved && valuation.status !== 'delivered' && (
                  <Button type="button" variant="secondary" onClick={() => void onDeliver()}>
                    Marcar como entregada
                  </Button>
                )}
              </div>
            </form>
            {approved ? (
              <p className="mt-3 text-sm text-slate-600">
                PTAM aprobado por {valuation.approved_by_name ?? '—'} el{' '}
                {formatDateTime(valuation.approved_at)}. Si el valor concluido cambia, la aprobación se
                limpia y hay que volver a aprobar.
              </p>
            ) : (
              <p className="mt-3 text-sm text-amber-800">
                PTAM en BORRADOR: sin aprobación de un profesional, el documento no es final y así lo
                indica en cada página.
                {!canApprove &&
                  ' Solo un evaluador (perito) o un administrador puede aprobarlo.'}
                {canApprove &&
                  valuation.status !== 'done' &&
                  ' Para aprobarlo, la evaluación debe estar concluida (guarda el cálculo primero).'}
              </p>
            )}
          </CardBody>
        </Card>

        {valuation.property_id && (
          <Card>
            <CardHeader
              title="Historial de evaluaciones del inmueble"
              subtitle="Otras evaluaciones del mismo inmueble, de la más reciente a la más antigua."
            />
            <CardBody>
              {history.length === 0 ? (
                <p className="text-sm text-slate-600">Esta es la única evaluación del inmueble.</p>
              ) : (
                <Table headers={['Solicitada', 'Finalidad', 'Valor concluido', 'Estado', 'PTAM', '']}>
                  {history.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{formatDate(item.requested_at)}</TableCell>
                      <TableCell>{VALUATION_PURPOSE_LABELS[item.purpose]}</TableCell>
                      <TableCell>
                        {item.conclusion_value !== null ? formatBRL(item.conclusion_value) : '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadge[item.status]}>{VALUATION_STATUS_LABELS[item.status]}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={isPtamApproved(item) ? 'success' : 'warning'}>
                          {isPtamApproved(item) ? 'Aprobado' : 'Borrador'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Link to={`/evaluaciones/${item.id}`} className="text-emerald-700 hover:underline">
                          Ver ficha
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </RequireRole>
  );
}
