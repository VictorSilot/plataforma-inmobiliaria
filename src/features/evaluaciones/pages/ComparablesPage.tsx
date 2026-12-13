import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import {
  createComparable,
  deleteComparable,
  linkComparableToValuation,
  listComparables,
  updateComparable,
} from '../services/comparables';
import { ComparableForm } from '../components/ComparableForm';
import {
  COMPARABLE_SOURCE_LABELS,
  VALUATION_PROPERTY_CONDITION_LABELS,
  VALUATION_PROPERTY_TYPE_LABELS,
  type Comparable,
  type ComparableFilters,
  type PropertyCondition,
  type PropertyType,
} from '../types';
import type { ComparableFormValues } from '../validation';

/**
 * Biblioteca de comparáveis (Etapa 10).
 *
 * Lista os comparáveis da empresa com filtros por bairro, tipo,
 * área, quartos, estado, valor e data do dado, e permite criar,
 * editar e excluir comparáveis da biblioteca. Um comparável
 * vinculado a uma avaliação não é excluído daqui: é desvinculado na
 * ficha da avaliação.
 *
 * Com `?valuation=<id>` na URL, a página serve para escolher um
 * comparável da biblioteca e vinculá-lo a essa avaliação.
 */
export function ComparablesPage() {
  const { companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const valuationId = searchParams.get('valuation');

  const [filters, setFilters] = useState<ComparableFilters>({ libraryOnly: true });
  const [editing, setEditing] = useState<Comparable | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const comparablesQuery = useQuery({
    queryKey: ['company', companyId, 'comparables', filters],
    queryFn: () => listComparables(companyId as string, filters),
    enabled: Boolean(companyId),
  });
  const comparables = comparablesQuery.data ?? [];

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['company', companyId, 'comparables'] });
  }

  function setFilter<K extends keyof ComparableFilters>(key: K, value: ComparableFilters[K] | '') {
    setFilters((prev) => {
      const next = { ...prev };
      if (value === '' || value === undefined) {
        delete next[key];
      } else {
        next[key] = value as ComparableFilters[K];
      }
      return next;
    });
  }

  async function onSubmitComparable(values: ComparableFormValues) {
    if (!companyId) return;
    setActionError(null);
    try {
      if (editing) {
        await updateComparable(editing.id, values);
        setActionNotice('Comparável atualizado.');
      } else {
        await createComparable(companyId, {
          ...values,
          valuation_id: valuationId ?? values.valuation_id ?? null,
        });
        setActionNotice(
          valuationId
            ? 'Comparável criado e vinculado à avaliação.'
            : 'Comparável criado na biblioteca.',
        );
      }
      setEditing(null);
      setCreating(false);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível salvar o comparável.');
    }
  }

  async function onDelete(comparable: Comparable) {
    setActionError(null);
    setActionNotice(null);
    try {
      await deleteComparable(comparable);
      setActionNotice('Comparável excluído da biblioteca.');
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível excluir o comparável.');
    }
  }

  async function onUseInValuation(comparable: Comparable) {
    if (!valuationId) return;
    setActionError(null);
    try {
      await linkComparableToValuation(comparable.id, valuationId);
      setActionNotice('Comparável vinculado à avaliação.');
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível vincular o comparável.');
    }
  }

  const showForm = creating || editing !== null;

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Biblioteca de comparáveis</h1>
            <p className="text-slate-600">
              {valuationId
                ? 'Escolha um comparável da biblioteca para vinculá-lo à avaliação, ou crie um novo.'
                : 'Comparáveis com fonte registrada, prontos para usar nas avaliações.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {valuationId && (
              <Link to={`/evaluaciones/${valuationId}`}>
                <Button variant="secondary">Voltar à avaliação</Button>
              </Link>
            )}
            {!showForm && (
              <Button
                onClick={() => {
                  setEditing(null);
                  setCreating(true);
                }}
              >
                Novo comparável
              </Button>
            )}
          </div>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}
        {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

        {showForm && (
          <Card>
            <CardHeader
              title={editing ? 'Editar comparável' : 'Novo comparável'}
              subtitle="A fonte é obrigatória: sem fonte, o comparável não pode ser usado em nenhum cálculo."
            />
            <CardBody>
              <ComparableForm
                comparable={editing}
                valuationId={valuationId}
                onSubmit={onSubmitComparable}
                onCancel={() => {
                  setEditing(null);
                  setCreating(false);
                }}
              />
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Filtros" subtitle="Filtre por bairro, tipo, área, quartos, estado, valor e data do dado." />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Bairro">
                <Input
                  placeholder="Centro"
                  value={filters.neighborhood ?? ''}
                  onChange={(event) => setFilter('neighborhood', event.target.value)}
                />
              </Field>
              <Field label="Tipo">
                <Select
                  value={filters.type ?? ''}
                  onChange={(event) => setFilter('type', (event.target.value as PropertyType) || '')}
                >
                  <option value="">Todos</option>
                  {Object.entries(VALUATION_PROPERTY_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Estado">
                <Select
                  value={filters.condition ?? ''}
                  onChange={(event) =>
                    setFilter('condition', (event.target.value as PropertyCondition) || '')
                  }
                >
                  <option value="">Todos</option>
                  {Object.entries(VALUATION_PROPERTY_CONDITION_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Quartos">
                <Input
                  type="number"
                  step="1"
                  min="0"
                  value={filters.bedrooms ?? ''}
                  onChange={(event) =>
                    setFilter('bedrooms', event.target.value === '' ? '' : Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Área total mínima (m²)">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={filters.minArea ?? ''}
                  onChange={(event) =>
                    setFilter('minArea', event.target.value === '' ? '' : Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Área total máxima (m²)">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={filters.maxArea ?? ''}
                  onChange={(event) =>
                    setFilter('maxArea', event.target.value === '' ? '' : Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Valor mínimo (R$)">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={filters.minValue ?? ''}
                  onChange={(event) =>
                    setFilter('minValue', event.target.value === '' ? '' : Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Valor máximo (R$)">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={filters.maxValue ?? ''}
                  onChange={(event) =>
                    setFilter('maxValue', event.target.value === '' ? '' : Number(event.target.value))
                  }
                />
              </Field>
              <Field label="Data do dado a partir de">
                <Input
                  type="date"
                  value={filters.referenceDateFrom ?? ''}
                  onChange={(event) => setFilter('referenceDateFrom', event.target.value)}
                />
              </Field>
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={filters.libraryOnly ?? false}
                onChange={(event) => setFilter('libraryOnly', event.target.checked ? true : '')}
              />
              Só comparáveis da biblioteca (sem avaliação atribuída)
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Comparáveis" subtitle={`${comparables.length} comparável(is) com os filtros atuais.`} />
          <CardBody>
            {comparablesQuery.isError && (
              <Alert variant="error">Não foi possível carregar os comparáveis da empresa.</Alert>
            )}
            <Table
              headers={['Bairro / Cidade', 'Tipo', 'Área / Quartos', 'Valor', 'Valor/m²', 'Fonte', 'Data do dado', '']}
              emptyMessage={comparablesQuery.isLoading ? 'Carregando…' : 'Não há comparáveis com esses filtros.'}
            >
              {comparables.map((comparable) => (
                <TableRow key={comparable.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {comparable.address_neighborhood ?? 'Sem bairro'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {comparable.address_city ?? '—'}
                      {comparable.valuation_id ? ' · Vinculado a uma avaliação' : ''}
                    </span>
                  </TableCell>
                  <TableCell>
                    {comparable.type ? VALUATION_PROPERTY_TYPE_LABELS[comparable.type] : '—'}
                    <span className="block text-xs text-slate-500">
                      {comparable.condition ? VALUATION_PROPERTY_CONDITION_LABELS[comparable.condition] : ''}
                    </span>
                  </TableCell>
                  <TableCell>
                    {comparable.total_area_m2 !== null ? `${comparable.total_area_m2} m²` : '—'}
                    <span className="block text-xs text-slate-500">
                      {comparable.bedrooms !== null ? `${comparable.bedrooms} quarto(s)` : ''}
                    </span>
                  </TableCell>
                  <TableCell>{formatBRL(comparable.value)}</TableCell>
                  <TableCell>
                    {comparable.value_per_m2 !== null ? formatBRL(comparable.value_per_m2) : '—'}
                  </TableCell>
                  <TableCell>
                    {COMPARABLE_SOURCE_LABELS[comparable.source]}
                    {comparable.source_url && (
                      <span className="block max-w-40 truncate text-xs text-slate-500" title={comparable.source_url}>
                        {comparable.source_url}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{formatDate(comparable.reference_date)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {valuationId && !comparable.valuation_id && (
                        <Button variant="secondary" size="sm" onClick={() => void onUseInValuation(comparable)}>
                          Usar na avaliação
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setCreating(false);
                          setEditing(comparable);
                        }}
                      >
                        Editar
                      </Button>
                      {!comparable.valuation_id && (
                        <Button variant="ghost" size="sm" onClick={() => void onDelete(comparable)}>
                          Excluir
                        </Button>
                      )}
                    </div>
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
