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

/** Alta de una reparación o inversión (Etapa 9). */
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
          <h1 className="text-2xl font-bold text-slate-900">Nueva reparación</h1>
          <p className="text-slate-600">
            Registra una reparación o una inversión/mejora vinculada a un inmueble y, cuando aplica,
            a un alquiler.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">
            No se pudieron cargar los inmuebles y contactos de la empresa.
          </Alert>
        )}

        <Card>
          <CardHeader
            title="Datos del proyecto"
            subtitle="La aprobación del gasto se hace después, en la ficha del proyecto."
          />
          <CardBody>
            {optionsQuery.isLoading ? (
              <p className="text-sm text-slate-500">Cargando…</p>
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
          ← Volver a reparaciones
        </Link>
      </div>
    </RequireRole>
  );
}
