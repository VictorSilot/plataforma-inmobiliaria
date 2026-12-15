import { Link } from 'react-router-dom';
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { formatDate } from '@/lib/utils';
import { useContracts } from '../hooks';
import { CONTRACT_STATUS_LABELS } from '../types';
import type { ContractFilters } from '../services/contracts';

/**
 * Contratos ancorados a um contato ou imóvel (Etapa 21).
 * Usado nas fichas de cliente e imóvel: lista título/estado/data com
 * enlace ao contrato e botão para gerar um novo já pré-vinculado.
 */
export function ContractsSection({
  companyId,
  filters,
  newContractQuery,
}: {
  companyId: string | null;
  filters: ContractFilters;
  newContractQuery: string;
}) {
  const { data: contracts, isLoading } = useContracts(companyId, filters);
  return (
    <Card>
      <CardHeader title="Contratos" subtitle="Contratos gerados e ancorados a este registro." />
      <CardBody className="space-y-3">
        {isLoading ? (
          <p className="text-sm text-slate-500">Carregando…</p>
        ) : (contracts ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Ainda não há contratos vinculados.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(contracts ?? []).map((contract) => (
              <li key={contract.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <Link to={`/contratos/${contract.id}`} className="font-medium text-emerald-700 hover:underline">
                    {contract.title}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {formatDate(contract.created_at)}
                    {contract.signed_at ? ` · assinado em ${formatDate(contract.signed_at)}` : ''}
                  </p>
                </div>
                <Badge variant={contract.status === 'active' ? 'success' : 'default'}>
                  {CONTRACT_STATUS_LABELS[contract.status]}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <Link to={`/contratos/nuevo?${newContractQuery}`}>
          <Button variant="secondary" size="sm">Gerar novo contrato</Button>
        </Link>
      </CardBody>
    </Card>
  );
}
