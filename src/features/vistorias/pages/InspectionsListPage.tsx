import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Select, Table, TableCell, TableRow } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { formatDateTime } from '@/lib/utils';
import { listInspections } from '../services/inspections';
import {
  INSPECTION_STATUS_LABELS,
  INSPECTION_TYPE_LABELS,
  type InspectionStatus,
  type InspectionType,
} from '../types';

const typeBadge: Record<InspectionType, 'info' | 'warning' | 'default'> = {
  entry: 'info',
  exit: 'warning',
  periodic: 'default',
};

const statusBadge: Record<InspectionStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'default',
  in_progress: 'info',
  done: 'success',
  cancelled: 'danger',
};

export function InspectionsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const inspectionsQuery = useQuery({
    queryKey: ['company', companyId, 'inspections', typeFilter, statusFilter],
    queryFn: () =>
      listInspections(companyId as string, {
        type: (typeFilter as InspectionType) || undefined,
        status: (statusFilter as InspectionStatus) || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const inspections = inspectionsQuery.data ?? [];

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Vistorias</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {inspections.length} vistoria(s)
            </p>
          </div>
          <Link to="/vistorias/nuevo">
            <Button>Nueva vistoria</Button>
          </Link>
        </div>

        {inspectionsQuery.isError && (
          <Alert variant="error">No se pudieron cargar las vistorias de la empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Vistorias de entrada, salida y periódicas"
            subtitle="Cada vistoria está vinculada a un inmueble y, cuando corresponde, a un alquiler. La comparación entrada/salida se ve en la ficha de cada vistoria."
          />
          <CardBody>
            <div className="mb-4 flex max-w-xl flex-wrap gap-3">
              <div className="w-48">
                <Field label="Tipo">
                  <Select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(INSPECTION_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="w-48">
                <Field label="Estado">
                  <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                    <option value="">Todos</option>
                    {Object.entries(INSPECTION_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
            <Table
              headers={['Tipo', 'Inmueble', 'Alquiler', 'Fecha', 'Inspector', 'Estado', '']}
              emptyMessage={inspectionsQuery.isLoading ? 'Cargando…' : 'No hay vistorias con ese filtro.'}
            >
              {inspections.map((inspection) => (
                <TableRow key={inspection.id}>
                  <TableCell>
                    <Badge variant={typeBadge[inspection.type]}>{INSPECTION_TYPE_LABELS[inspection.type]}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{inspection.property_title}</div>
                    <div className="text-xs text-slate-500">{inspection.property_code}</div>
                  </TableCell>
                  <TableCell>{inspection.rental_label ?? '—'}</TableCell>
                  <TableCell>{formatDateTime(inspection.inspection_date)}</TableCell>
                  <TableCell>{inspection.inspector_name ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant={statusBadge[inspection.status]}>
                      {INSPECTION_STATUS_LABELS[inspection.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link to={`/vistorias/${inspection.id}`} className="text-emerald-700 hover:underline">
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
