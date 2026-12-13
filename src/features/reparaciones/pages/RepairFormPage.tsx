import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { RepairForm } from '../components/RepairForm';
import { createRepair, listRepairOptions } from '../services/repairs';
import type { RepairProjectFormValues } from '../validation';

/** Criação de uma reparação ou investimento (Etapa 9). */
export function RepairFormPage() {
  const navigate = useNavigate();
  const { companyId } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'repair-options'],
    queryFn: () => listRepairOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const createMutation = useMutation({
    mutationFn: (values: RepairProjectFormValues) =>
      createRepair(companyId as string, values, profile?.id ?? null),
    onSuccess: (repair) => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'repairs'] });
      navigate(`/reparaciones/${repair.id}`);
    },
    onError: (error) => setSubmitError(errorMessage(error)),
  });

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nova reparação</h1>
          <p className="text-slate-600">
            Registra uma reparação ou um investimento/melhoria vinculado a um imóvel e, quando aplicável,
            a uma locação.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">
            Não foi possível carregar os imóveis e contatos da empresa.
          </Alert>
        )}

        <Card>
          <CardHeader
            title="Dados do projeto"
            subtitle="A aprovação do gasto é feita depois, na ficha do projeto."
          />
          <CardBody>
            {optionsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : (
              <RepairForm
                options={optionsQuery.data ?? { properties: [], contacts: [], rentals: [] }}
                onSubmit={(values) => {
                  setSubmitError(null);
                  createMutation.mutate(values);
                }}
                submitting={createMutation.isPending}
                submitError={submitError}
              />
            )}
          </CardBody>
        </Card>

        <Link to="/reparaciones" className="text-sm text-emerald-700 hover:underline">
          ← Voltar às reparações
        </Link>
      </div>
    </RequireRole>
  );
}
