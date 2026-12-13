import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Card, CardBody, CardHeader } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { VisitForm } from '../components/VisitForm';
import {
  createVisit,
  findOverlappingVisitsForScheduling,
  getVisit,
  listVisitOptions,
  updateVisit,
} from '../services/visits';
import type { VisitScheduleFormValues } from '../validation';

/**
 * Cadastro e edição de visita (Etapa 5).
 * Ao editar, o formulário também permite mudar o status (ex.:
 * marcá-la como reagendada). O resultado é registrado na ficha da
 * visita, não aqui.
 */
export function VisitFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const { companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'visit-options'],
    queryFn: () => listVisitOptions(companyId as string),
    enabled: Boolean(companyId),
  });

  const visitQuery = useQuery({
    queryKey: ['company', companyId, 'visits', id],
    queryFn: () => getVisit(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const saveMutation = useMutation({
    mutationFn: async (values: VisitScheduleFormValues & { scheduled_at: string }) => {
      if (!companyId) throw new Error('Empresa não informada.');
      if (isEditing) {
        await updateVisit(id as string, values);
      } else {
        await createVisit(companyId, values, user?.id ?? null);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'visits'] });
      navigate('/visitas');
    },
  });

  const isLoading = optionsQuery.isLoading || (isEditing && visitQuery.isLoading);

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isEditing ? 'Editar visita' : 'Agendar visita'}
          </h1>
          <p className="text-slate-600">
            {isEditing
              ? 'Mude a data, a hora, a duração ou os participantes. Para registrar o resultado, use a ficha da visita.'
              : 'Escolha imóvel, cliente, corretor, data, hora e duração prevista.'}
          </p>
        </div>

        {saveMutation.isError && (
          <Alert variant="error">{errorMessage(saveMutation.error)}</Alert>
        )}
        {isEditing && visitQuery.isError && (
          <Alert variant="error">Não foi possível carregar a visita.</Alert>
        )}
        {isEditing && !visitQuery.isLoading && !visitQuery.data && (
          <Alert variant="warning">A visita não existe nesta empresa.</Alert>
        )}

        <Card>
          <CardHeader title={isEditing ? 'Dados da visita' : 'Nova visita'} />
          <CardBody>
            {isLoading ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : (
              <VisitForm
                visit={visitQuery.data ?? null}
                options={
                  optionsQuery.data ?? { properties: [], clients: [], brokers: [] }
                }
                checkOverlap={async (candidate) =>
                  findOverlappingVisitsForScheduling(companyId as string, candidate)
                }
                onSubmit={async (values) => {
                  await saveMutation.mutateAsync(values);
                }}
                onCancel={() => navigate('/visitas')}
              />
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
