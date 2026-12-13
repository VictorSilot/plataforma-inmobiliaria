import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatDate } from '@/lib/utils';
import { useContracts } from '../hooks';
import { CONTRACT_STATUS_LABELS } from '../types';
import type { ContractStatus } from '../types';
import type { ContractFilters } from '../services/contracts';

const STATUS_BADGE_VARIANT: Record<
  ContractStatus,
  'success' | 'warning' | 'default' | 'danger' | 'info'
> = {
  draft: 'default',
  pending_signature: 'warning',
  active: 'success',
  expired: 'warning',
  terminated: 'danger',
  cancelled: 'default',
};

export function ContractsListPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<ContractFilters>({});

  const { data: contracts, isLoading, isError, error } = useContracts(companyId, filters);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar seus contratos.</Alert>;
  }

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput }));
  };

  const setFilter = <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Contratos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Contratos gerados a partir de modelos, com seu PDF e seu histórico de versões.
          </p>
        </div>
        <Link to="/contratos/nuevo">
          <Button>Gerar contrato</Button>
        </Link>
      </div>

      <Card>
        <CardBody className="space-y-4">
          <form onSubmit={applySearch} className="flex flex-wrap gap-2">
            <div className="min-w-52 flex-1">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por título…"
                aria-label="Buscar contratos"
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
                onChange={(event) => setFilter('status', (event.target.value || '') as ContractStatus | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(CONTRACT_STATUS_LABELS) as ContractStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {CONTRACT_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {isError && <Alert variant="error">{error instanceof Error ? error.message : 'Não foi possível carregar os contratos.'}</Alert>}
          {isLoading ? (
            <p className="text-sm text-slate-500">Carregando contratos…</p>
          ) : (
            <Table
              headers={['Título', 'Estado', 'Modelo (versão)', 'Atualizado', 'Ações']}
              emptyMessage={contracts?.length ? undefined : 'Ainda não há contratos. Gere o primeiro com o botão acima.'}
            >
              {(contracts ?? []).map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell>
                    <span className="font-medium text-slate-900">{contract.title}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[contract.status]}>
                      {CONTRACT_STATUS_LABELS[contract.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {contract.template_id
                      ? `v${contract.template_version ?? '—'}`
                      : 'Contrato livre'}
                  </TableCell>
                  <TableCell>{formatDate(contract.updated_at)}</TableCell>
                  <TableCell>
                    <Link to={`/contratos/${contract.id}`}>
                      <Button variant="secondary" size="sm">
                        Ver ficha
                      </Button>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
