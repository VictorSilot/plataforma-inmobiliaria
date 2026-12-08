import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { listUpcomingVisits, listVisitOptions, listVisits } from '../services/visits';
import { VISIT_OUTCOME_LABELS, VISIT_STATUS_LABELS, type VisitStatus } from '../types';

const statusBadge: Record<VisitStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'info',
  confirmed: 'success',
  done: 'default',
  cancelled: 'danger',
  no_show: 'warning',
  rescheduled: 'warning',
};

/** Agrupa visitas por fecha (yyyy-MM-dd) para la vista de agenda. */
function groupByDay(
  visits: Array<{ scheduled_at: string }>,
): Array<{ day: string; items: typeof visits }> {
  const groups = new Map<string, typeof visits>();
  for (const visit of visits) {
    const day = visit.scheduled_at.slice(0, 10);
    const list = groups.get(day) ?? [];
    list.push(visit);
    groups.set(day, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, items]) => ({ day, items }));
}

export function VisitsPage() {
  const { company, companyId } = useCurrentCompany();
  const [searchParams, setSearchParams] = useSearchParams();
  const [brokerFilter, setBrokerFilter] = useState(searchParams.get('corredor') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('estado') ?? '');
  const [dateFilter, setDateFilter] = useState(searchParams.get('fecha') ?? '');

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'visit-options'],
    queryFn: () => listVisitOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const visitsQuery = useQuery({
    queryKey: ['company', companyId, 'visits', brokerFilter, statusFilter, dateFilter],
    queryFn: () =>
      listVisits(companyId as string, {
        brokerId: brokerFilter || undefined,
        status: (statusFilter as VisitStatus) || undefined,
        fromDate: dateFilter || undefined,
        toDate: dateFilter || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const remindersQuery = useQuery({
    queryKey: ['company', companyId, 'visits', 'upcoming'],
    queryFn: () => listUpcomingVisits(companyId as string, 7),
    enabled: Boolean(companyId),
  });

  const visits = visitsQuery.data ?? [];
  const reminders = remindersQuery.data ?? [];
  const grouped = useMemo(() => groupByDay(visits), [visits]);

  function applyFilter(next: { broker?: string; status?: string; date?: string }) {
    const params = new URLSearchParams(searchParams);
    const broker = next.broker ?? brokerFilter;
    const status = next.status ?? statusFilter;
    const date = next.date ?? dateFilter;
    if (broker) params.set('corredor', broker);
    else params.delete('corredor');
    if (status) params.set('estado', status);
    else params.delete('estado');
    if (date) params.set('fecha', date);
    else params.delete('fecha');
    setSearchParams(params, { replace: true });
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Agenda de visitas</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {visits.length} visita(s)
            </p>
          </div>
          <Link to="/visitas/nueva">
            <Button>Agendar visita</Button>
          </Link>
        </div>

        {visitsQuery.isError && (
          <Alert variant="error">No se pudieron cargar las visitas de la empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Próximas visitas (recordatorios)"
            subtitle="Agendadas o confirmadas en los próximos 7 días. Los recordatorios por WhatsApp llegan en la Etapa 14."
          />
          <CardBody className="px-0 py-0">
            {remindersQuery.isLoading ? (
              <p className="px-5 py-6 text-sm text-slate-500">Cargando…</p>
            ) : (
              <Table
                headers={['Fecha y hora', 'Inmueble', 'Cliente', 'Corredor']}
                emptyMessage={
                  reminders.length === 0
                    ? 'No hay visitas próximas en los próximos 7 días.'
                    : undefined
                }
              >
                {reminders.map((visit) => (
                  <TableRow key={visit.id}>
                    <TableCell>
                      <Link
                        to={`/visitas/${visit.id}`}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {formatDateTime(visit.scheduled_at)}
                      </Link>
                    </TableCell>
                    <TableCell>{visit.property_title}</TableCell>
                    <TableCell>{visit.client_name}</TableCell>
                    <TableCell>{visit.broker_name}</TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Agenda" subtitle="Filtra por corredor, estado o fecha." />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Corredor">
                <Select
                  value={brokerFilter}
                  onChange={(event) => {
                    setBrokerFilter(event.target.value);
                    applyFilter({ broker: event.target.value });
                  }}
                >
                  <option value="">Todos</option>
                  {(optionsQuery.data?.brokers ?? []).map((broker) => (
                    <option key={broker.id} value={broker.id}>
                      {broker.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Estado">
                <Select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value);
                    applyFilter({ status: event.target.value });
                  }}
                >
                  <option value="">Todos</option>
                  {(Object.keys(VISIT_STATUS_LABELS) as VisitStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {VISIT_STATUS_LABELS[status]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Fecha">
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(event) => {
                    setDateFilter(event.target.value);
                    applyFilter({ date: event.target.value });
                  }}
                />
              </Field>
            </div>

            {visitsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Cargando…</p>
            ) : visits.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                No hay visitas con estos filtros.
              </p>
            ) : (
              grouped.map((group) => (
                <div key={group.day}>
                  <h3 className="mb-2 text-sm font-semibold text-slate-700">
                    {formatDate(group.day)}
                  </h3>
                  <Table
                    headers={['Hora', 'Inmueble', 'Cliente', 'Corredor', 'Estado', 'Resultado']}
                  >
                    {group.items.map((visit) => (
                      <TableRow key={visit.id}>
                        <TableCell>
                          <Link
                            to={`/visitas/${visit.id}`}
                            className="font-medium text-emerald-700 hover:underline"
                          >
                            {formatDateTime(visit.scheduled_at).slice(11)}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{visit.property_title}</p>
                          <p className="text-xs text-slate-500">{visit.property_code}</p>
                        </TableCell>
                        <TableCell>{visit.client_name}</TableCell>
                        <TableCell>{visit.broker_name}</TableCell>
                        <TableCell>
                          <Badge variant={statusBadge[visit.status]}>
                            {VISIT_STATUS_LABELS[visit.status]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {visit.outcome ? VISIT_OUTCOME_LABELS[visit.outcome] : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </Table>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
