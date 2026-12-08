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
 * Biblioteca de comparables (Etapa 10).
 *
 * Lista los comparables de la empresa con filtros por barrio, tipo,
 * área, dormitorios, estado, valor y fecha del dato, y permite crear,
 * editar y borrar comparables de la biblioteca. Un comparable
 * vinculado a una evaluación no se borra desde aquí: se desvincula en
 * la ficha de la evaluación.
 *
 * Con `?valuation=<id>` en la URL, la página sirve para elegir un
 * comparable de la biblioteca y vincularlo a esa evaluación.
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
        setActionNotice('Comparable actualizado.');
      } else {
        await createComparable(companyId, {
          ...values,
          valuation_id: valuationId ?? values.valuation_id ?? null,
        });
        setActionNotice(
          valuationId
            ? 'Comparable creado y vinculado a la evaluación.'
            : 'Comparable creado en la biblioteca.',
        );
      }
      setEditing(null);
      setCreating(false);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo guardar el comparable.');
    }
  }

  async function onDelete(comparable: Comparable) {
    setActionError(null);
    setActionNotice(null);
    try {
      await deleteComparable(comparable);
      setActionNotice('Comparable borrado de la biblioteca.');
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo borrar el comparable.');
    }
  }

  async function onUseInValuation(comparable: Comparable) {
    if (!valuationId) return;
    setActionError(null);
    try {
      await linkComparableToValuation(comparable.id, valuationId);
      setActionNotice('Comparable vinculado a la evaluación.');
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'No se pudo vincular el comparable.');
    }
  }

  const showForm = creating || editing !== null;

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Biblioteca de comparables</h1>
            <p className="text-slate-600">
              {valuationId
                ? 'Elige un comparable de la biblioteca para vincularlo a la evaluación, o crea uno nuevo.'
                : 'Comparables con fuente registrada, listos para usar en las evaluaciones.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {valuationId && (
              <Link to={`/evaluaciones/${valuationId}`}>
                <Button variant="secondary">Volver a la evaluación</Button>
              </Link>
            )}
            {!showForm && (
              <Button
                onClick={() => {
                  setEditing(null);
                  setCreating(true);
                }}
              >
                Nuevo comparable
              </Button>
            )}
          </div>
        </div>

        {actionError && <Alert variant="error">{actionError}</Alert>}
        {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

        {showForm && (
          <Card>
            <CardHeader
              title={editing ? 'Editar comparable' : 'Nuevo comparable'}
              subtitle="La fuente es obligatoria: sin fuente, el comparable no puede usarse en ningún cálculo."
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
          <CardHeader title="Filtros" subtitle="Filtra por barrio, tipo, área, dormitorios, estado, valor y fecha del dato." />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Barrio">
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
              <Field label="Dormitorios">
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
              <Field label="Fecha del dato desde">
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
              Solo comparables de la biblioteca (sin evaluación asignada)
            </label>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Comparables" subtitle={`${comparables.length} comparable(s) con los filtros actuales.`} />
          <CardBody>
            {comparablesQuery.isError && (
              <Alert variant="error">No se pudieron cargar los comparables de la empresa.</Alert>
            )}
            <Table
              headers={['Barrio / Ciudad', 'Tipo', 'Área / Dorm.', 'Valor', 'Valor/m²', 'Fuente', 'Fecha del dato', '']}
              emptyMessage={comparablesQuery.isLoading ? 'Cargando…' : 'No hay comparables con esos filtros.'}
            >
              {comparables.map((comparable) => (
                <TableRow key={comparable.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {comparable.address_neighborhood ?? 'Sin barrio'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {comparable.address_city ?? '—'}
                      {comparable.valuation_id ? ' · Vinculado a una evaluación' : ''}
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
                      {comparable.bedrooms !== null ? `${comparable.bedrooms} dorm.` : ''}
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
                          Usar en la evaluación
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
                          Borrar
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
