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

/** Lista de imóveis com busca e filtros avançados. */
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
          <h1 className="text-2xl font-bold text-slate-900">Imóveis</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · {properties.length} imóvel(is)
          </p>
        </div>
        <Link to="/inmuebles/nuevo">
          <Button>Novo imóvel</Button>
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
        <Alert variant="error">Não foi possível carregar os imóveis.</Alert>
      )}

      <Card>
        <CardHeader title="Imóveis da empresa" />
        <CardBody className="px-0 py-0">
          {propertiesQuery.isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Carregando…</p>
          ) : (
            <Table
              headers={['Código', 'Imóvel', 'Tipo', 'Finalidade', 'Valor', 'Status']}
              emptyMessage={
                properties.length === 0
                  ? 'Não há imóveis com estes filtros. Crie o primeiro com «Novo imóvel».'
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
                          .join(' · ') || 'Sem endereço cadastrado'}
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
