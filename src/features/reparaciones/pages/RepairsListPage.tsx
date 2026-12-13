import { useState } from 'react';
import { Link } from 'react-router-dom';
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
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { listRepairs } from '../services/repairs';
import {
  REPAIR_KIND_LABELS,
  REPAIR_STATUS_LABELS,
  type RepairKind,
  type RepairStatus,
} from '../types';

const statusBadge: Record<RepairStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  planned: 'warning',
  quoted: 'info',
  approved: 'success',
  in_progress: 'info',
  done: 'success',
  cancelled: 'danger',
};

export function RepairsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [statusFilter, setStatusFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');

  const repairsQuery = useQuery({
    queryKey: ['company', companyId, 'repairs', statusFilter, kindFilter],
    queryFn: () =>
      listRepairs(companyId as string, {
        status: (statusFilter as RepairStatus) || undefined,
        kind: (kindFilter as RepairKind) || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const repairs = repairsQuery.data ?? [];

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Reparações e investimentos</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {repairs.length} proyecto(s)
            </p>
          </div>
          <Link to="/reparaciones/nueva">
            <Button>Nova reparação</Button>
          </Link>
        </div>

        {repairsQuery.isError && (
          <Alert variant="error">Não foi possível carregar as reparações da empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Projetos de reparação e investimento"
            subtitle="Cada projeto está vinculado a seu imóvel e, quando aplicável, a sua locação. O valor do investimento nunca é o valor da locação."
          />
          <CardBody>
            <div className="mb-4 flex max-w-xl flex-wrap gap-4">
              <div className="w-48">
                <Field label="Estado">
                  <Select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                  >
                    <option value="">Todos</option>
                    {Object.entries(REPAIR_STATUS_LABELS)
                      .filter(([value]) => value !== 'reimbursed')
                      .map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                  </Select>
                </Field>
              </div>
              <div className="w-48">
                <Field label="Classificação">
                  <Select
                    value={kindFilter}
                    onChange={(event) => setKindFilter(event.target.value)}
                  >
                    <option value="">Todas</option>
                    {Object.entries(REPAIR_KIND_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
            <Table
              headers={[
                'Projeto',
                'Imóvel',
                'Classificação',
                'Estimado',
                'Pago',
                'Estado',
                '',
              ]}
              emptyMessage={
                repairsQuery.isLoading ? 'Carregando…' : 'Não há reparações com esse filtro.'
              }
            >
              {repairs.map((repair) => (
                <TableRow key={repair.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{repair.title}</span>
                    <span className="block text-xs text-slate-500">
                      {repair.rental_label ?? 'Sem locação vinculada'} · creado{' '}
                      {formatDate(repair.created_at)}
                    </span>
                  </TableCell>
                  <TableCell>
                    {repair.property_title}
                    <span className="block text-xs text-slate-500">{repair.property_code}</span>
                  </TableCell>
                  <TableCell>{REPAIR_KIND_LABELS[repair.kind]}</TableCell>
                  <TableCell>{formatBRL(repair.estimated_value)}</TableCell>
                  <TableCell>{formatBRL(repair.actual_value)}</TableCell>
                  <TableCell>
                    <Badge variant={statusBadge[repair.status]}>
                      {REPAIR_STATUS_LABELS[repair.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link
                      to={`/reparaciones/${repair.id}`}
                      className="text-emerald-700 hover:underline"
                    >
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
