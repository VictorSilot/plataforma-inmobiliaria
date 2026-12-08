import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { hasRole } from '@/lib/roles';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Modal,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { errorMessage, formatDate, formatDateTime } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { BrokerForm } from '../components/BrokerForm';
import { getBrokerDashboard, setBrokerStatus, updateBroker } from '../services/brokers';
import {
  BROKER_DOCUMENT_TYPES,
  BROKER_SPECIALTIES,
  BROKER_STATUS_LABELS,
} from '../types';
import type { BrokerFormValues } from '../validation';

const specialtyLabel = new Map<string, string>(BROKER_SPECIALTIES.map((s) => [s.value, s.label]));
const documentTypeLabel = new Map(BROKER_DOCUMENT_TYPES.map((t) => [t.value, t.label]));

const visitStatusBadge: Record<string, 'success' | 'info' | 'default' | 'warning' | 'danger'> = {
  scheduled: 'info',
  confirmed: 'success',
  done: 'default',
  cancelled: 'danger',
  no_show: 'warning',
  rescheduled: 'warning',
};

const VISIT_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  done: 'Realizada',
  cancelled: 'Cancelada',
  no_show: 'No asistió',
  rescheduled: 'Reagendada',
};

const VISIT_OUTCOME_LABELS: Record<string, string> = {
  interested: 'Interesado',
  not_interested: 'Sin interés',
  proposal: 'Quiere propuesta',
  undecided: 'Indeciso',
  no_answer: 'Sin respuesta',
};

export function BrokerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { companyId } = useCurrentCompany();
  const { roleNames } = useCurrentUser();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isAdmin = hasRole(roleNames, 'admin');

  const dashboardQuery = useQuery({
    queryKey: ['company', companyId, 'brokers', id, 'dashboard'],
    queryFn: () => getBrokerDashboard(companyId as string, id as string),
    enabled: Boolean(companyId && id),
  });

  const dashboard = dashboardQuery.data;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'brokers'] });
  }

  const saveMutation = useMutation({
    mutationFn: async (values: BrokerFormValues) => {
      if (!id) throw new Error('Falta el corredor.');
      await updateBroker(id, {
        creci: values.creci,
        creci_state: values.creci_state,
        specialties: values.specialties,
        status: values.status,
        hired_at: values.hired_at,
        documents: values.documents,
      });
    },
    onSuccess: () => {
      setMessage({ type: 'success', text: 'Corredor actualizado.' });
      setEditOpen(false);
      refresh();
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const statusMutation = useMutation({
    mutationFn: (status: 'active' | 'inactive') => setBrokerStatus(id as string, status),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        {dashboardQuery.isLoading && <p className="text-sm text-slate-500">Cargando…</p>}
        {dashboardQuery.isError && (
          <Alert variant="error">No se pudo cargar la ficha del corredor.</Alert>
        )}
        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}

        {dashboard && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{dashboard.broker.full_name}</h1>
                <p className="text-slate-600">
                  CRECI {dashboard.broker.creci} · {dashboard.broker.creci_state} ·{' '}
                  {BROKER_STATUS_LABELS[dashboard.broker.status]}
                </p>
              </div>
              <div className="flex gap-2">
                <Link to="/corredores" className="text-sm font-medium text-emerald-700 hover:underline">
                  ← Volver a corredores
                </Link>
                {isAdmin && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
                      Editar ficha
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate(
                          dashboard.broker.status === 'active' ? 'inactive' : 'active',
                        )
                      }
                    >
                      {dashboard.broker.status === 'active' ? 'Desactivar' : 'Activar'}
                    </Button>
                  </>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Clientes asignados', value: dashboard.counts.assignedClients },
                { label: 'Captaciones activas', value: dashboard.counts.activeCaptures },
                { label: 'Visitas totales', value: dashboard.counts.totalVisits },
                { label: 'Visitas próximas', value: dashboard.counts.upcomingVisits },
                { label: 'Visitas realizadas', value: dashboard.counts.doneVisits },
              ].map((stat) => (
                <Card key={stat.label}>
                  <CardBody>
                    <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
                    <p className="text-sm text-slate-600">{stat.label}</p>
                  </CardBody>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader title="Datos profesionales" />
              <CardBody className="space-y-2 text-sm">
                <p>
                  <span className="font-medium text-slate-700">Correo: </span>
                  {dashboard.broker.email}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Teléfono: </span>
                  {dashboard.broker.phone ?? '—'}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Cargo: </span>
                  {dashboard.broker.job_title ?? '—'}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Especialidades: </span>
                  {dashboard.broker.specialties.length === 0
                    ? '—'
                    : dashboard.broker.specialties
                        .map((s) => specialtyLabel.get(s) ?? s)
                        .join(', ')}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Contratado el: </span>
                  {formatDate(dashboard.broker.hired_at)}
                </p>
                <div>
                  <p className="font-medium text-slate-700">Documentos profesionales:</p>
                  {dashboard.broker.documents.length === 0 ? (
                    <p className="text-slate-500">Sin documentos registrados.</p>
                  ) : (
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {dashboard.broker.documents.map((doc, index) => (
                        <li key={`${doc.storage_path}-${index}`}>
                          {documentTypeLabel.get(doc.document_type) ?? doc.document_type} ·{' '}
                          {doc.file_name} ·{' '}
                          <span className="text-slate-500">{doc.storage_path}</span>
                          {doc.verified_at && (
                            <> · verificado el {formatDate(doc.verified_at)}</>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title={`Clientes asignados (${dashboard.assignedClients.length})`} />
              <CardBody className="px-0 py-0">
                <Table
                  headers={['Cliente', 'Estado']}
                  emptyMessage={
                    dashboard.assignedClients.length === 0
                      ? 'Este corredor no tiene clientes asignados todavía.'
                      : undefined
                  }
                >
                  {dashboard.assignedClients.map((client) => (
                    <TableRow key={client.id}>
                      <TableCell>{client.full_name}</TableCell>
                      <TableCell>{client.status}</TableCell>
                    </TableRow>
                  ))}
                </Table>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title={`Captaciones (${dashboard.captures.length})`} />
              <CardBody className="px-0 py-0">
                <Table
                  headers={['Inmueble', 'Estado', 'Captación', 'Vigencia hasta']}
                  emptyMessage={
                    dashboard.captures.length === 0
                      ? 'Este corredor no tiene captaciones todavía.'
                      : undefined
                  }
                >
                  {dashboard.captures.map((capture) => (
                    <TableRow key={capture.id}>
                      <TableCell>
                        <p className="font-medium">{capture.property_title}</p>
                        <p className="text-xs text-slate-500">{capture.property_code}</p>
                      </TableCell>
                      <TableCell>{capture.status}</TableCell>
                      <TableCell>{formatDate(capture.capture_date)}</TableCell>
                      <TableCell>{formatDate(capture.end_date)}</TableCell>
                    </TableRow>
                  ))}
                </Table>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title={`Visitas (${dashboard.visits.length})`}
                actions={
                  <Link
                    to={`/visitas?corredor=${dashboard.broker.id}`}
                    className="text-sm font-medium text-emerald-700 hover:underline"
                  >
                    Ver agenda del corredor →
                  </Link>
                }
              />
              <CardBody className="px-0 py-0">
                <Table
                  headers={['Fecha y hora', 'Inmueble', 'Cliente', 'Estado', 'Resultado']}
                  emptyMessage={
                    dashboard.visits.length === 0
                      ? 'Este corredor no tiene visitas todavía.'
                      : undefined
                  }
                >
                  {dashboard.visits.map((visit) => (
                    <TableRow key={visit.id}>
                      <TableCell>
                        <Link
                          to={`/visitas/${visit.id}`}
                          className="font-medium text-emerald-700 hover:underline"
                        >
                          {formatDateTime(visit.scheduled_at)}
                        </Link>
                      </TableCell>
                      <TableCell>{visit.property_title}</TableCell>
                      <TableCell>{visit.client_name}</TableCell>
                      <TableCell>
                        <Badge variant={visitStatusBadge[visit.status] ?? 'default'}>
                          {VISIT_STATUS_LABELS[visit.status] ?? visit.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {visit.outcome ? VISIT_OUTCOME_LABELS[visit.outcome] ?? visit.outcome : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
              </CardBody>
            </Card>
          </>
        )}
      </div>

      {dashboard && (
        <Modal open={editOpen} title="Editar corredor" onClose={() => setEditOpen(false)}>
          <BrokerForm
            broker={dashboard.broker}
            availableProfiles={[]}
            onSubmit={async (values) => {
              await saveMutation.mutateAsync(values);
            }}
            onCancel={() => setEditOpen(false)}
          />
        </Modal>
      )}
    </RequireRole>
  );
}
