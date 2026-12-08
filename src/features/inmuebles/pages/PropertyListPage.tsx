import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import {
  PROPERTY_PURPOSE_LABELS,
  PROPERTY_STATUS_BADGE,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  mainPrice,
  type PropertyFilters,
} from '../types';
import { listProperties } from '../services/properties';
import { PropertyFiltersForm } from '../components/PropertyFiltersForm';

/** Lista de inmuebles con búsqueda y filtros avanzados. */
export function PropertyListPage() {
  const { company, companyId } = useCurrentCompany();
  const [filters, setFilters] = useState<PropertyFilters>({});

  const propertiesQuery = useQuery({
    queryKey: ['properties', companyId, filters],
    queryFn: () => listProperties(companyId as string, filters),
    enabled: Boolean(companyId),
  });
  const properties = propertiesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Inmuebles</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · {properties.length} inmueble(s)
          </p>
        </div>
        <Link to="/inmuebles/nuevo">
          <Button>Nuevo inmueble</Button>
        </Link>
      </div>

      <Card>
        <CardBody>
          <PropertyFiltersForm
            filters={filters}
            onChange={setFilters}
            onClear={() => setFilters({})}
          />
        </CardBody>
      </Card>

      {propertiesQuery.isError && (
        <Alert variant="error">No se pudieron cargar los inmuebles.</Alert>
      )}

      <Card>
        <CardHeader title="Inmuebles de la empresa" />
        <CardBody className="px-0 py-0">
          {propertiesQuery.isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Cargando…</p>
          ) : (
            <Table
              headers={['Código', 'Inmueble', 'Tipo', 'Finalidad', 'Valor', 'Estado']}
              emptyMessage={
                properties.length === 0
                  ? 'No hay inmuebles con estos filtros. Crea el primero con «Nuevo inmueble».'
                  : undefined
              }
            >
              {properties.map((property) => {
                const price = mainPrice(property);
                return (
                  <TableRow key={property.id}>
                    <TableCell>
                      <Link
                        to={`/inmuebles/${property.id}`}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {property.code}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Link
                        to={`/inmuebles/${property.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {property.title}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {[property.address_neighborhood, property.address_city]
                          .filter(Boolean)
                          .join(' · ') || 'Sin dirección registrada'}
                      </p>
                    </TableCell>
                    <TableCell>{PROPERTY_TYPE_LABELS[property.type]}</TableCell>
                    <TableCell>{PROPERTY_PURPOSE_LABELS[property.purpose]}</TableCell>
                    <TableCell>{price !== null ? formatBRL(price) : '—'}</TableCell>
                    <TableCell>
                      <Badge variant={PROPERTY_STATUS_BADGE[property.status]}>
                        {PROPERTY_STATUS_LABELS[property.status]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
