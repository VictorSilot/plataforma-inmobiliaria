import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatDate } from '@/lib/utils';
import { useAllDeadlines, useJudicialCases } from '../hooks';
import { CASE_STATUS_LABELS, LAUDO_STATUS_LABELS } from '../types';
import type { CaseStatus } from '../types';
import type { JudicialCaseFilters } from '../services/cases';

const STATUS_BADGE_VARIANT: Record<CaseStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  active: 'success',
  suspended: 'warning',
  archived: 'default',
  closed: 'info',
  cancelled: 'danger',
};

export function CasesListPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<JudicialCaseFilters>({});

  const { data: cases, isLoading, isError, error } = useJudicialCases(companyId, filters);
  const { data: deadlines } = useAllDeadlines(companyId);

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        No tienes empresa todavía. Crea una empresa para gestionar tus pericias judiciales.
      </Alert>
    );
  }

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput }));
  };

  const setFilter = <K extends keyof JudicialCaseFilters>(key: K, value: JudicialCaseFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const overdueDeadlines = (deadlines ?? []).filter((d) => d.isOverdue);
  const upcomingDeadlines = (deadlines ?? []).filter((d) => !d.isOverdue && !d.deadline_resolved_at);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pericias judiciales</h1>
          <p className="mt-1 text-sm text-slate-500">
            Expedientes de pericia vinculados a procesos judiciales, con sus plazos, diligencias y
            laudos. Los expedientes judiciales no se mezclan con las evaluaciones comerciales.
          </p>
        </div>
        <Link to="/pericias/nuevo">
          <Button>Nuevo expediente</Button>
        </Link>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Calendario procesal</h2>
          {overdueDeadlines.length > 0 && (
            <Alert variant="error">
              {overdueDeadlines.length === 1
                ? 'Hay 1 plazo vencido sin atender.'
                : `Hay ${overdueDeadlines.length} plazos vencidos sin atender.`}
            </Alert>
          )}
          {(deadlines ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No hay plazos registrados.</p>
          ) : (
            <ul className="space-y-2">
              {[...overdueDeadlines, ...upcomingDeadlines].slice(0, 10).map((deadline) => (
                <li key={deadline.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant={deadline.isOverdue ? 'danger' : 'info'}>
                    {deadline.deadlineLabel}
                  </Badge>
                  <Link
                    to={`/pericias/${deadline.judicial_case_id}`}
                    className="font-medium text-emerald-700 hover:underline"
                  >
                    {deadline.case_number}
                  </Link>
                  <span className="text-slate-600">{deadline.description}</span>
                  <span className="text-slate-500">
                    vence {deadline.deadline_at ? formatDate(deadline.deadline_at) : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-4">
          <form onSubmit={applySearch} className="flex flex-wrap gap-2">
            <div className="min-w-52 flex-1">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por número de proceso…"
                aria-label="Buscar expedientes"
              />
            </div>
            <Button type="submit" variant="secondary">
              Buscar
            </Button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Estado">
              <Select
                value={filters.status ?? ''}
                onChange={(event) =>
                  setFilter('status', (event.target.value || '') as CaseStatus | '')
                }
              >
                <option value="">Todos</option>
                {Object.entries(CASE_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {isError && <Alert variant="error">{error?.message ?? 'No se pudieron cargar los expedientes.'}</Alert>}

          {isLoading ? (
            <p className="text-sm text-slate-500">Cargando expedientes…</p>
          ) : (cases ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">
              No hay expedientes todavía. Crea el primero con el botón «Nuevo expediente».
            </p>
          ) : (
            <Table
              headers={[
                'Proceso',
                'Tribunal / Vara',
                'Objeto',
                'Estado',
                'Laudo',
                'Nombramiento',
              ]}
            >
              {(cases ?? []).map((judicialCase) => (
                <TableRow key={judicialCase.id}>
                  <TableCell>
                    <Link
                      to={`/pericias/${judicialCase.id}`}
                      className="font-medium text-emerald-700 hover:underline"
                    >
                      {judicialCase.case_number}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {[judicialCase.court, judicialCase.vara].filter(Boolean).join(' — ') || '—'}
                  </TableCell>
                  <TableCell>{judicialCase.object}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[judicialCase.status]}>
                      {CASE_STATUS_LABELS[judicialCase.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        judicialCase.laudo_status === 'approved' ||
                        judicialCase.laudo_status === 'delivered'
                          ? 'success'
                          : 'warning'
                      }
                    >
                      {LAUDO_STATUS_LABELS[judicialCase.laudo_status]}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatDate(judicialCase.appointment_date)}</TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
