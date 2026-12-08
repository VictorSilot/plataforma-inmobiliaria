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
 * Alta y edición de visita (Etapa 5).
 * Al editar, el formulario permite también cambiar el estado (p. ej.
 * marcarla como reagendada). El resultado se registra en la ficha de
 * la visita, no aquí.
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
      if (!companyId) throw new Error('Falta la empresa.');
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
              ? 'Cambia la fecha, la hora, la duración o los participantes. Para registrar el resultado, usa la ficha de la visita.'
              : 'Elige inmueble, cliente, corredor, fecha, hora y duración prevista.'}
          </p>
        </div>

        {saveMutation.isError && (
          <Alert variant="error">{errorMessage(saveMutation.error)}</Alert>
        )}
        {isEditing && visitQuery.isError && (
          <Alert variant="error">No se pudo cargar la visita.</Alert>
        )}
        {isEditing && !visitQuery.isLoading && !visitQuery.data && (
          <Alert variant="warning">La visita no existe en esta empresa.</Alert>
        )}

        <Card>
          <CardHeader title={isEditing ? 'Datos de la visita' : 'Nueva visita'} />
          <CardBody>
            {isLoading ? (
              <p className="text-sm text-slate-500">Cargando…</p>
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
