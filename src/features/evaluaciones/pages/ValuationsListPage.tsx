import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { listValuations } from '../services/valuations';
import { PTAM_STATUS_LABELS, VALUATION_STATUS_LABELS, isPtamApproved, type ValuationStatus } from '../types';

const statusBadge: Record<ValuationStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  requested: 'default',
  in_progress: 'info',
  done: 'success',
  delivered: 'success',
  cancelled: 'danger',
};

export function ValuationsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [statusFilter, setStatusFilter] = useState('');

  const valuationsQuery = useQuery({
    queryKey: ['company', companyId, 'valuations', statusFilter],
    queryFn: () =>
      listValuations(companyId as string, {
        status: (statusFilter as ValuationStatus) || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const valuations = valuationsQuery.data ?? [];

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Evaluaciones</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {valuations.length} evaluación(es)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/evaluaciones/comparables">
              <Button variant="secondary">Biblioteca de comparables</Button>
            </Link>
            <Link to="/evaluaciones/nueva">
              <Button>Nueva evaluación</Button>
            </Link>
          </div>
        </div>

        {valuationsQuery.isError && (
          <Alert variant="error">No se pudieron cargar las evaluaciones de la empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Evaluaciones inmobiliarias"
            subtitle="Cada evaluación está vinculada a un inmueble y a su solicitante. El PTAM es borrador hasta que un profesional lo aprueba."
          />
          <CardBody>
            <div className="mb-4 max-w-xs">
              <Field label="Estado">
                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">Todos</option>
                  {Object.entries(VALUATION_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Table
              headers={['Inmueble', 'Solicitante', 'Evaluador', 'Valor concluido', 'Solicitada', 'Estado', 'PTAM', '']}
              emptyMessage={valuationsQuery.isLoading ? 'Cargando…' : 'No hay evaluaciones con ese filtro.'}
            >
              {valuations.map((valuation) => (
                <TableRow key={valuation.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {valuation.property_title ?? 'Sin inmueble vinculado'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {valuation.property_code ?? '—'} · {valuation.property_address}
                    </span>
                  </TableCell>
                  <TableCell>{valuation.requester_name}</TableCell>
                  <TableCell>
                    {valuation.appraiser_name ?? 'Sin asignar'}
                    {valuation.appraiser_creci && (
                      <span className="block text-xs text-slate-500">CRECI {valuation.appraiser_creci}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {valuation.conclusion_value !== null ? formatBRL(valuation.conclusion_value) : '—'}
                  </TableCell>
                  <TableCell>{formatDate(valuation.requested_at)}</TableCell>
                  <TableCell>
                    <Badge variant={statusBadge[valuation.status]}>
                      {VALUATION_STATUS_LABELS[valuation.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={isPtamApproved(valuation) ? 'success' : 'warning'}>
                      {isPtamApproved(valuation) ? PTAM_STATUS_LABELS.approved : 'Borrador'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link to={`/evaluaciones/${valuation.id}`} className="text-emerald-700 hover:underline">
                      Ver ficha
                    </Link>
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
