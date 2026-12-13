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
 * Ficha de uma avaliação (Etapa 10).
 *
 * Reúne: dados do imóvel (com fotos), solicitante e avaliador,
 * comparáveis vinculados com seus ajustes, memória de cálculo, valor
 * concluído, aprovação do PTAM, entrega e histórico de avaliações
 * do mesmo imóvel.
 *
 * O cálculo é transparente: o usuário escreve o ajuste em R$ e o
 * motivo de cada comparável, vê o estimado ao vivo e o salva. Se
 * algum comparável não tem fonte registrada, o cálculo é bloqueado
 * e a tela diz qual é (a base já o impede com NOT NULL; este
 * é a segunda trava, na aplicação).
 */

interface AdjustmentDraft {
  amount: number;
  reason: string;
}

/** Extrai o motivo do ajuste da descrição salva em valuation_items. */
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

  // Inicializa os ajustes editáveis a partir da memória salva.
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

  // Estimado ao vivo com os ajustes atuais (sem salvar).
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
      return { result: null, error: error instanceof Error ? error.message : 'Não foi possível calcular.' };
    }
  }, [comparables, adjustments]);

  // Memória salva (a última calculada e persistida).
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

  // Preenche o formulário do valor concluído quando chega a avaliação.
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
   * Executa uma ação e mostra seu aviso. A ação pode retornar
   * o aviso (quando depende do resultado, como o estimado) ou
   * deixá-lo ao parâmetro `notice`.
   */
  async function runAction(action: () => Promise<string | void>, notice = '') {
    setActionError(null);
    setActionNotice(null);
    try {
      const actionNotice = await action();
      setActionNotice(actionNotice || notice);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível completar a ação.');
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
      return `Cálculo salvo. Valor estimado: ${formatBRL(result.estimate)}.`;
    });
  }

  async function onSaveConclusion(values: ConclusionFormValues) {
    if (!valuation) return;
    await runAction(async () => {
      await updateConclusion(valuation, values);
      return 'Valor concluído atualizado. Se a avaliação estava aprovada, a aprovação foi limpa e é preciso aprovar novamente.';
    });
  }

  async function onApprove() {
    if (!valuation || !profile) return;
    await runAction(async () => {
      await approveValuation(valuation, profile.id);
    }, 'PTAM aprovado. Já não é um rascunho.');
  }

  async function onDeliver() {
    if (!valuation) return;
    await runAction(async () => {
      await markValuationDelivered(valuation);
    }, 'Avaliação marcada como entregue.');
  }

  async function onLinkLibrary() {
    if (!libraryComparableId) return;
    await runAction(async () => {
      await linkComparableToValuation(libraryComparableId, id as string);
      setLibraryComparableId('');
    }, 'Comparável da biblioteca vinculado à avaliação.');
  }

  async function onUnlink(comparable: Comparable) {
    await runAction(async () => {
      await unlinkComparable(comparable.id);
    }, 'Comparável desvinculado e devolvido à biblioteca. Recalcula para atualizar o estimado.');
  }

  if (valuationQuery.isLoading || calculationQuery.isLoading) {
    return <p className="text-slate-600">Carregando…</p>;
  }

  if (!valuation) {
    return (
      <div className="space-y-4">
        <Alert variant="error">A avaliação não existe ou não pertence a esta empresa.</Alert>
        <Link to="/evaluaciones" className="text-emerald-700 hover:underline">
          Voltar às avaliações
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
              {valuation.property_title ?? 'Avaliação sem imóvel'}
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
              <Button variant="secondary">Voltar</Button>
            </Link>
          </div>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}
        {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusBadge[valuation.status]}>{VALUATION_STATUS_LABELS[valuation.status]}</Badge>
          <Badge variant={approved ? 'success' : 'warning'}>
            {approved ? PTAM_STATUS_LABELS.approved : 'PTAM: Rascunho'}
          </Badge>
          <span className="text-sm text-slate-600">
            {valuation.conclusion_value !== null
              ? `Valor concluído: ${formatBRL(valuation.conclusion_value)}`
              : 'Sem valor concluído ainda'}
          </span>
        </div>

        <Card>
          <CardHeader title="Imóvel avaliado" subtitle="Dados do imóvel, solicitante e avaliador." />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Imóvel</dt>
                <dd className="text-slate-900">
                  {valuation.property_title ?? 'Sem imóvel vinculado'} ({valuation.property_code ?? '—'})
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
                <dt className="font-medium text-slate-700">Avaliador</dt>
                <dd className="text-slate-900">
                  {valuation.appraiser_name ?? 'Não atribuído'}
                  {valuation.appraiser_creci ? ` · CRECI ${valuation.appraiser_creci}` : ''}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Método</dt>
                <dd className="text-slate-900">{VALUATION_METHOD_LABELS[valuation.method]}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Dados de mercado</dt>
                <dd className="text-slate-900">
                  {valuation.market_data.indice_referencia ?? 'Sem índice de referência'}
                </dd>
                <dd className="text-slate-600">
                  {valuation.market_data.fuente_datos_mercado ?? 'Sem fonte de dados de mercado'}
                </dd>
              </div>
            </dl>
            {photos.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Fotos do imóvel ({photos.length})
                </p>
                <ul className="space-y-1 text-sm text-slate-600">
                  {photos.map((photo) => (
                    <li key={photo.id}>
                      {photo.is_cover ? '★ ' : ''}
                      {photo.caption ?? photo.file_name ?? photo.storage_path}
                      {photo.storage_path.startsWith('pendiente/')
                        ? ' — pendente de envio ao Storage'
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
                    runAction(() => setValuationStatus(valuation.id, 'in_progress'), 'Avaliação em andamento.')
                  }
                >
                  Iniciar avaliação
                </Button>
              )}
              {valuation.status !== 'cancelled' && valuation.status !== 'delivered' && (
                <Button
                  variant="danger"
                  onClick={() =>
                    runAction(() => setValuationStatus(valuation.id, 'cancelled'), 'Avaliação cancelada.')
                  }
                >
                  Cancelar avaliação
                </Button>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Comparáveis vinculados"
            subtitle="Cada comparável mostra sua fonte. Sem fonte não entra no cálculo: a tela o bloqueia."
          />
          <CardBody>
            {comparables.length === 0 ? (
              <p className="text-sm text-slate-600">
                Ainda não há comparáveis vinculados. Adicione um da biblioteca ou crie um novo.
              </p>
            ) : (
              <Table headers={['Comparável', 'Valor', 'Ajuste (R$)', 'Motivo do ajuste', 'Ajustado', '']}>
                {comparables.map((comparable) => {
                  const draft = adjustments[comparable.id] ?? { amount: 0, reason: '' };
                  const adjusted = Math.round((comparable.value + draft.amount) * 100) / 100;
                  return (
                    <TableRow key={comparable.id}>
                      <TableCell>
                        <span className="font-medium text-slate-900">
                          {comparable.address_neighborhood ?? 'Sem bairro'}
                          {comparable.address_city ? ` · ${comparable.address_city}` : ''}
                        </span>
                        <span className="block text-xs text-slate-500">
                          Fonte: {COMPARABLE_SOURCE_LABELS[comparable.source]}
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
                          aria-label={`Ajuste do comparável ${comparable.address_neighborhood ?? ''}`}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={draft.reason}
                          placeholder="Motivo do ajuste"
                          onChange={(event) =>
                            setAdjustments((prev) => ({
                              ...prev,
                              [comparable.id]: {
                                amount: prev[comparable.id]?.amount ?? 0,
                                reason: event.target.value,
                              },
                            }))
                          }
                          aria-label={`Motivo do ajuste do comparável ${comparable.address_neighborhood ?? ''}`}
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
                <Field label="Adicionar comparável da biblioteca">
                  <Select value={libraryComparableId} onChange={(event) => setLibraryComparableId(event.target.value)}>
                    <option value="">Selecione…</option>
                    {library.map((comparable) => (
                      <option key={comparable.id} value={comparable.id}>
                        {comparable.address_neighborhood ?? 'Sem bairro'} · {formatBRL(comparable.value)} ·{' '}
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
                <Button variant="secondary">Novo comparável</Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Cálculo do valor estimado"
            subtitle="Média simples dos valores ajustados. O método definitivo é confirmado por Victor (decisão 10, pendente)."
          />
          <CardBody>
            {liveResult.error && <Alert variant="error">{liveResult.error}</Alert>}
            {liveResult.result && (
              <div className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm">
                <p>
                  Valor estimado ao vivo:{' '}
                  <strong className="text-emerald-800">{formatBRL(liveResult.result.estimate)}</strong>{' '}
                  (média de {liveResult.result.count} comparáveis ajustados)
                </p>
              </div>
            )}
            {comparables.length === 0 && (
              <p className="mb-4 text-sm text-slate-600">
                Adicione ao menos um comparável com fonte para calcular o valor estimado.
              </p>
            )}
            <Button
              disabled={comparables.length === 0 || Boolean(liveResult.error)}
              onClick={() => void onSaveCalculation()}
            >
              Salvar cálculo e definir valor concluído
            </Button>
            <p className="mt-2 text-xs text-slate-500">
              Ao salvar, o valor concluído fica igual ao valor estimado e a avaliação passa a
              &ldquo;Concluída&rdquo;. O avaliador pode ajustar depois o valor concluído com seu
              fundamentação.
            </p>
          </CardBody>
        </Card>

        <CalculationMemory
          comparables={comparables}
          result={savedResult}
          note="Memória salva do último cálculo. Se você alterar os ajustes ou os comparáveis, salve o cálculo novamente para atualizá-la."
        />

        <Card>
          <CardHeader
            title="Valor concluído e aprovação do PTAM"
            subtitle="O valor concluído é julgamento do avaliador. O PTAM só é final quando um profissional o aprove."
          />
          <CardBody>
            <form
              onSubmit={conclusionForm.handleSubmit((values) => void onSaveConclusion(values))}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Valor concluído (R$) *" error={conclusionForm.formState.errors.conclusion_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...conclusionForm.register('conclusion_value', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Fundamentação" error={conclusionForm.formState.errors.conclusion_notes?.message}>
                  <Textarea {...conclusionForm.register('conclusion_notes')} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="secondary" loading={conclusionForm.formState.isSubmitting}>
                  Salvar valor concluído
                </Button>
                {canApprove && !approved && valuation.status === 'done' && (
                  <Button type="button" onClick={() => void onApprove()}>
                    Aprovar PTAM
                  </Button>
                )}
                {approved && valuation.status !== 'delivered' && (
                  <Button type="button" variant="secondary" onClick={() => void onDeliver()}>
                    Marcar como entregue
                  </Button>
                )}
              </div>
            </form>
            {approved ? (
              <p className="mt-3 text-sm text-slate-600">
                PTAM aprovado por {valuation.approved_by_name ?? '—'} em{' '}
                {formatDateTime(valuation.approved_at)}. Se o valor concluído mudar, a aprovação é
                limpa e é preciso aprovar novamente.
              </p>
            ) : (
              <p className="mt-3 text-sm text-amber-800">
                PTAM em RASCUNHO: sem aprovação de um profissional, o documento não é final e assim o
                indica em cada página.
                {!canApprove &&
                  ' Só um avaliador (perito) ou um administrador pode aprová-lo.'}
                {canApprove &&
                  valuation.status !== 'done' &&
                  ' Para aprová-lo, a avaliação deve estar concluída (salve o cálculo primeiro).'}
              </p>
            )}
          </CardBody>
        </Card>

        {valuation.property_id && (
          <Card>
            <CardHeader
              title="Histórico de avaliações do imóvel"
              subtitle="Outras avaliações do mesmo imóvel, da mais recente à mais antiga."
            />
            <CardBody>
              {history.length === 0 ? (
                <p className="text-sm text-slate-600">Esta é a única avaliação do imóvel.</p>
              ) : (
                <Table headers={['Solicitada', 'Finalidade', 'Valor concluído', 'Estado', 'PTAM', '']}>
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
                          {isPtamApproved(item) ? 'Aprovado' : 'Rascunho'}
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
