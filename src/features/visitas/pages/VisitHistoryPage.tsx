import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  Field,
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import {
  listVisitsByClient,
  listVisitsByProperty,
  listVisitOptions,
} from '../services/visits';
import { VISIT_OUTCOME_LABELS, VISIT_STATUS_LABELS, type VisitStatus } from '../types';

const statusBadge: Record<VisitStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'info',
  confirmed: 'success',
  done: 'default',
  cancelled: 'danger',
  no_show: 'warning',
  rescheduled: 'warning',
};

/**
 * Histórico de visitas (Etapa 5).
 *
 * Mostra as visitas de um imóvel ou de um cliente, da mais
 * recente para a mais antiga, com seu resultado. Chega-se a partir da ficha
 * de uma visita ou escolhendo o imóvel ou o cliente nos filtros.
 */
export function VisitHistoryPage() {
  const { companyId } = useCurrentCompany();
  const [searchParams, setSearchParams] = useSearchParams();
  const [propertyFilter, setPropertyFilter] = useState(searchParams.get('inmueble') ?? '');
  const [clientFilter, setClientFilter] = useState(searchParams.get('cliente') ?? '');

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'visit-options'],
    queryFn: () => listVisitOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const propertyHistoryQuery = useQuery({
    queryKey: ['company', companyId, 'visits', 'by-property', propertyFilter],
    queryFn: () => listVisitsByProperty(companyId as string, propertyFilter),
    enabled: Boolean(companyId && propertyFilter),
  });

  const clientHistoryQuery = useQuery({
    queryKey: ['company', companyId, 'visits', 'by-client', clientFilter],
    queryFn: () => listVisitsByClient(companyId as string, clientFilter),
    enabled: Boolean(companyId && clientFilter),
  });

  const propertyHistory = propertyHistoryQuery.data ?? [];
  const clientHistory = clientHistoryQuery.data ?? [];

  function applyParams(next: { property?: string; client?: string }) {
    const params = new URLSearchParams(searchParams);
    const property = next.property ?? propertyFilter;
    const client = next.client ?? clientFilter;
    if (property) params.set('inmueble', property);
    else params.delete('inmueble');
    if (client) params.set('cliente', client);
    else params.delete('cliente');
    setSearchParams(params, { replace: true });
  }

  const properties = optionsQuery.data?.properties ?? [];
  const clients = optionsQuery.data?.clients ?? [];

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Histórico de visitas</h1>
          <p className="text-slate-600">
            Visitas de um imóvel ou de um cliente, da mais recente para a mais antiga.
          </p>
        </div>

        <Card>
          <CardHeader title="Filtros" />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Imóvel">
                <Select
                  value={propertyFilter}
                  onChange={(event) => {
                    setPropertyFilter(event.target.value);
                    applyParams({ property: event.target.value });
                  }}
                >
                  <option value="">Selecione um imóvel…</option>
                  {properties.map((property) => (
                    <option key={property.id} value={property.id}>
                      {property.code} · {property.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Cliente">
                <Select
                  value={clientFilter}
                  onChange={(event) => {
                    setClientFilter(event.target.value);
                    applyParams({ client: event.target.value });
                  }}
                >
                  <option value="">Selecione um cliente…</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.full_name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {!propertyFilter && !clientFilter && (
              <Alert variant="info" className="mt-4">
                Escolha um imóvel ou um cliente para ver seu histórico de visitas.
              </Alert>
            )}
          </CardBody>
        </Card>

        {propertyFilter && (
          <Card>
            <CardHeader title="Histórico do imóvel" />
            <CardBody className="px-0 py-0">
              {propertyHistoryQuery.isLoading ? (
                <p className="px-5 py-6 text-sm text-slate-500">Carregando…</p>
              ) : propertyHistoryQuery.isError ? (
                <Alert variant="error" className="m-5">
                  Não foi possível carregar o histórico do imóvel.
                </Alert>
              ) : (
                <Table
                  headers={['Data e hora', 'Cliente', 'Corretor', 'Status', 'Resultado', 'Próxima ação']}
                  emptyMessage={
                    propertyHistory.length === 0
                      ? 'Este imóvel ainda não tem visitas.'
                      : undefined
                  }
                >
                  {propertyHistory.map((visit) => (
                    <TableRow key={visit.id}>
                      <TableCell>
                        <Link
                          to={`/visitas/${visit.id}`}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          {formatDateTime(visit.scheduled_at)}
                        </Link>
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
                      <TableCell>{visit.next_action ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </Table>
              )}
            </CardBody>
          </Card>
        )}

        {clientFilter && (
          <Card>
            <CardHeader title="Histórico do cliente" />
            <CardBody className="px-0 py-0">
              {clientHistoryQuery.isLoading ? (
                <p className="px-5 py-6 text-sm text-slate-500">Carregando…</p>
              ) : clientHistoryQuery.isError ? (
                <Alert variant="error" className="m-5">
                  Não foi possível carregar o histórico do cliente.
                </Alert>
              ) : (
                <Table
                  headers={['Data e hora', 'Imóvel', 'Corretor', 'Status', 'Resultado', 'Próxima ação']}
                  emptyMessage={
                    clientHistory.length === 0
                      ? 'Este cliente ainda não tem visitas.'
                      : undefined
                  }
                >
                  {clientHistory.map((visit) => (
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
                      <TableCell>{visit.broker_name}</TableCell>
                      <TableCell>
                        <Badge variant={statusBadge[visit.status]}>
                          {VISIT_STATUS_LABELS[visit.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {visit.outcome ? VISIT_OUTCOME_LABELS[visit.outcome] : '—'}
                      </TableCell>
                      <TableCell>{visit.next_action ?? '—'}</TableCell>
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
