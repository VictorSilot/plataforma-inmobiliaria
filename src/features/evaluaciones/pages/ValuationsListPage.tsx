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
            <h1 className="text-2xl font-bold text-slate-900">Avaliações</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {valuations.length} avaliação(ões)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/evaluaciones/comparables">
              <Button variant="secondary">Biblioteca de comparáveis</Button>
            </Link>
            <Link to="/evaluaciones/nueva">
              <Button>Nova avaliação</Button>
            </Link>
          </div>
        </div>

        {valuationsQuery.isError && (
          <Alert variant="error">Não foi possível carregar as avaliações da empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Avaliações imobiliárias"
            subtitle="Cada avaliação está vinculada a um imóvel e ao seu solicitante. O PTAM é rascunho até que um profissional o aprove."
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
              headers={['Imóvel', 'Solicitante', 'Avaliador', 'Valor concluído', 'Solicitada', 'Estado', 'PTAM', '']}
              emptyMessage={valuationsQuery.isLoading ? 'Carregando…' : 'Não há avaliações com esse filtro.'}
            >
              {valuations.map((valuation) => (
                <TableRow key={valuation.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">
                      {valuation.property_title ?? 'Sem imóvel vinculado'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {valuation.property_code ?? '—'} · {valuation.property_address}
                    </span>
                  </TableCell>
                  <TableCell>{valuation.requester_name}</TableCell>
                  <TableCell>
                    {valuation.appraiser_name ?? 'Não atribuído'}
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
                      {isPtamApproved(valuation) ? PTAM_STATUS_LABELS.approved : 'Rascunho'}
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
