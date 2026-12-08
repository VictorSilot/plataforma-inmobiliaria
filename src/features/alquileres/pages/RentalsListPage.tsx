import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Field, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL, formatDate } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { listRentals } from '../services/rentals';
import { RENTAL_CONTRACT_STATUS_LABELS, type RentalContractStatus } from '../types';

const statusBadge: Record<RentalContractStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  draft: 'default',
  active: 'success',
  expired: 'warning',
  terminated: 'info',
  cancelled: 'danger',
  under_renewal: 'info',
};

export function RentalsListPage() {
  const { company, companyId } = useCurrentCompany();
  const [statusFilter, setStatusFilter] = useState('');

  const rentalsQuery = useQuery({
    queryKey: ['company', companyId, 'rentals', statusFilter],
    queryFn: () =>
      listRentals(companyId as string, {
        status: (statusFilter as RentalContractStatus) || undefined,
      }),
    enabled: Boolean(companyId),
  });

  const rentals = rentalsQuery.data ?? [];

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Alquileres</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {rentals.length} alquiler(es)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/alquileres/vencimientos">
              <Button variant="secondary">Calendario de vencimientos</Button>
            </Link>
            <Link to="/alquileres/liquidaciones">
              <Button variant="secondary">Liquidaciones</Button>
            </Link>
            <Link to="/alquileres/nuevo">
              <Button>Nuevo alquiler</Button>
            </Link>
          </div>
        </div>

        {rentalsQuery.isError && (
          <Alert variant="error">No se pudieron cargar los alquileres de la empresa.</Alert>
        )}

        <Card>
          <CardHeader title="Alquileres activos y anteriores" subtitle="Cada alquiler está vinculado a su inmueble, propietario, inquilino y corredor." />
          <CardBody>
            <div className="mb-4 max-w-xs">
              <Field label="Estado">
                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="">Todos</option>
                  {Object.entries(RENTAL_CONTRACT_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Table
              headers={['Inmueble', 'Inquilino', 'Propietario', 'Valor mensual', 'Vigencia', 'Estado', '']}
              emptyMessage={rentalsQuery.isLoading ? 'Cargando…' : 'No hay alquileres con ese filtro.'}
            >
              {rentals.map((rental) => (
                <TableRow key={rental.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{rental.property_title}</span>
                    <span className="block text-xs text-slate-500">
                      {rental.property_code} · {rental.property_address}
                    </span>
                  </TableCell>
                  <TableCell>{rental.tenant_name}</TableCell>
                  <TableCell>{rental.owner_name}</TableCell>
                  <TableCell>{formatBRL(rental.monthly_value)}</TableCell>
                  <TableCell>
                    {formatDate(rental.start_date)} — {formatDate(rental.end_date)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusBadge[rental.status]}>
                      {RENTAL_CONTRACT_STATUS_LABELS[rental.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link to={`/alquileres/${rental.id}`} className="text-emerald-700 hover:underline">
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
