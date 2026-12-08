import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
} from '@/components/ui';
import { errorMessage, formatBRL, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { VisitResultForm } from '../components/VisitResultForm';
import { getVisit, recordVisitResult, setVisitStatus } from '../services/visits';
import {
  VISIT_INTEREST_LABELS,
  VISIT_OUTCOME_LABELS,
  VISIT_STATUS_LABELS,
  type VisitStatus,
} from '../types';
import type { VisitResultFormValues } from '../validation';

const statusBadge: Record<VisitStatus, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'info',
  confirmed: 'success',
  done: 'default',
  cancelled: 'danger',
  no_show: 'warning',
  rescheduled: 'warning',
};

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const visitQuery = useQuery({
    queryKey: ['company', companyId, 'visits', id],
    queryFn: () => getVisit(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const visit = visitQuery.data ?? null;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'visits'] });
  }

  const statusMutation = useMutation({
    mutationFn: (status: VisitStatus) => setVisitStatus(id as string, status),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const resultMutation = useMutation({
    mutationFn: (values: VisitResultFormValues) => recordVisitResult(id as string, values),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const canRecordResult = visit && (visit.status === 'scheduled' || visit.status === 'confirmed' || visit.status === 'done' || visit.status === 'rescheduled');

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="max-w-3xl space-y-6">
        {visitQuery.isLoading && <p className="text-sm text-slate-500">Cargando…</p>}
        {visitQuery.isError && (
          <Alert variant="error">No se pudo cargar la visita.</Alert>
        )}
        {!visitQuery.isLoading && !visit && (
          <Alert variant="warning">La visita no existe en esta empresa.</Alert>
        )}
        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}

        {visit && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Visita · {formatDateTime(visit.scheduled_at)}</h1>
                <p className="text-slate-600">
                  {visit.property_title} · {visit.client_name}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to="/visitas" className="text-sm font-medium text-emerald-700 hover:underline">
                  ← Volver a la agenda
                </Link>
                <Link to={`/visitas/${visit.id}/editar`}>
                  <Button variant="secondary" size="sm">
                    Editar / reagendar
                  </Button>
                </Link>
              </div>
            </div>

            <Card>
              <CardHeader
                title="Datos de la visita"
                actions={
                  <Badge variant={statusBadge[visit.status]}>
                    {VISIT_STATUS_LABELS[visit.status]}
                  </Badge>
                }
              />
              <CardBody className="space-y-2 text-sm">
                <p>
                  <span className="font-medium text-slate-700">Inmueble: </span>
                  {visit.property_code} · {visit.property_title}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Dirección: </span>
                  {visit.property_address}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Cliente: </span>
                  {visit.client_name}
                  {visit.client_phone ? ` · ${visit.client_phone}` : ''}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Corredor: </span>
                  {visit.broker_name} · CRECI {visit.broker_creci}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Fecha y hora: </span>
                  {formatDateTime(visit.scheduled_at)}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Duración prevista: </span>
                  {visit.duration_minutes ?? 60} minutos
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {visit.status === 'scheduled' && (
                    <Button
                      size="sm"
                      loading={statusMutation.isPending}
                      onClick={() => statusMutation.mutate('confirmed')}
                    >
                      Confirmar visita
                    </Button>
                  )}
                  {(visit.status === 'scheduled' || visit.status === 'confirmed') && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={statusMutation.isPending}
                      onClick={() => statusMutation.mutate('no_show')}
                    >
                      Marcar «no asistió»
                    </Button>
                  )}
                  {visit.status !== 'cancelled' && visit.status !== 'done' && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={statusMutation.isPending}
                      onClick={() => statusMutation.mutate('cancelled')}
                    >
                      Cancelar visita
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>

            {visit.status === 'done' && (
              <Card>
                <CardHeader title="Resultado registrado" />
                <CardBody className="space-y-2 text-sm">
                  <p>
                    <span className="font-medium text-slate-700">Resultado: </span>
                    {visit.outcome ? VISIT_OUTCOME_LABELS[visit.outcome] : '—'}
                  </p>
                  <p>
                    <span className="font-medium text-slate-700">Nivel de interés: </span>
                    {visit.interest_level ? VISIT_INTEREST_LABELS[visit.interest_level] : '—'}
                  </p>
                  {visit.proposal_value !== null && (
                    <p>
                      <span className="font-medium text-slate-700">Propuesta: </span>
                      {formatBRL(visit.proposal_value)}
                    </p>
                  )}
                  <p>
                    <span className="font-medium text-slate-700">Comentario: </span>
                    {visit.feedback ?? '—'}
                  </p>
                  <p>
                    <span className="font-medium text-slate-700">Próxima acción: </span>
                    {visit.next_action ?? '—'}
                    {visit.next_action_at ? ` · ${formatDate(visit.next_action_at)}` : ''}
                  </p>
                </CardBody>
              </Card>
            )}

            {canRecordResult && (
              <Card>
                <CardHeader
                  title="Registrar resultado"
                  subtitle="Marca la visita como realizada y guarda el resultado, el interés y la próxima acción."
                />
                <CardBody>
                  <VisitResultForm
                    visit={visit}
                    onSubmit={async (values) => {
                      await resultMutation.mutateAsync(values);
                    }}
                  />
                </CardBody>
              </Card>
            )}

            <div className="flex flex-wrap gap-4 text-sm">
              <Link
                to={`/visitas/historial?inmueble=${visit.property_id}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                Historial de este inmueble →
              </Link>
              <Link
                to={`/visitas/historial?cliente=${visit.client_id}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                Historial de este cliente →
              </Link>
              <Link
                to={`/corredores/${visit.broker_id}`}
                className="font-medium text-emerald-700 hover:underline"
              >
                Ficha del corredor →
              </Link>
            </div>

            <Button variant="ghost" size="sm" onClick={() => navigate('/visitas')}>
              Volver a la agenda
            </Button>
          </>
        )}
      </div>
    </RequireRole>
  );
}
