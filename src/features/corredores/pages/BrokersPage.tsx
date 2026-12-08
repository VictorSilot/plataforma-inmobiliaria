import { useState } from 'react';
import { Link } from 'react-router-dom';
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
import { errorMessage } from '@/lib/utils';
import { RequireRole } from '@/components/guards';
import { BrokerForm } from '../components/BrokerForm';
import {
  createBroker,
  listAvailableProfiles,
  listBrokers,
  setBrokerStatus,
  updateBroker,
} from '../services/brokers';
import { BROKER_SPECIALTIES, BROKER_STATUS_LABELS, type BrokerWithProfile } from '../types';
import type { BrokerFormValues } from '../validation';

const statusBadge: Record<BrokerWithProfile['status'], 'success' | 'default' | 'warning'> = {
  active: 'success',
  inactive: 'default',
  suspended: 'warning',
};

const specialtyLabel = new Map<string, string>(BROKER_SPECIALTIES.map((s) => [s.value, s.label]));

export function BrokersPage() {
  const { company, companyId } = useCurrentCompany();
  const { roleNames } = useCurrentUser();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BrokerWithProfile | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isAdmin = hasRole(roleNames, 'admin');

  const brokersQuery = useQuery({
    queryKey: ['company', companyId, 'brokers'],
    queryFn: () => listBrokers(companyId as string),
    enabled: Boolean(companyId),
  });
  const profilesQuery = useQuery({
    queryKey: ['company', companyId, 'brokers', 'available-profiles'],
    queryFn: () => listAvailableProfiles(companyId as string),
    enabled: Boolean(companyId) && modalOpen && !editing,
  });

  const brokers = brokersQuery.data ?? [];

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId, 'brokers'] });
  }

  const saveMutation = useMutation({
    mutationFn: async (values: BrokerFormValues) => {
      if (!companyId) throw new Error('Falta la empresa.');
      if (editing) {
        await updateBroker(editing.id, {
          creci: values.creci,
          creci_state: values.creci_state,
          specialties: values.specialties,
          status: values.status,
          hired_at: values.hired_at,
          documents: values.documents,
        });
      } else {
        await createBroker(companyId, values);
      }
    },
    onSuccess: () => {
      setMessage({
        type: 'success',
        text: editing ? 'Corredor actualizado.' : 'Corredor creado.',
      });
      setModalOpen(false);
      setEditing(null);
      refresh();
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ broker, status }: { broker: BrokerWithProfile; status: 'active' | 'inactive' }) =>
      setBrokerStatus(broker.id, status),
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(broker: BrokerWithProfile) {
    setEditing(broker);
    setModalOpen(true);
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Corredores</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {brokers.length} corredor(es)
            </p>
          </div>
          {isAdmin && <Button onClick={openCreate}>Nuevo corredor</Button>}
        </div>

        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}
        {brokersQuery.isError && (
          <Alert variant="error">No se pudieron cargar los corredores de la empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Equipo de corredores"
            subtitle="Cada corredor es un usuario de la empresa con CRECI. Desactivar un corredor no borra su historial: sus captaciones y visitas se conservan."
          />
          <CardBody className="px-0 py-0">
            {brokersQuery.isLoading ? (
              <p className="px-5 py-6 text-sm text-slate-500">Cargando…</p>
            ) : (
              <Table
                headers={['Corredor', 'CRECI', 'Especialidades', 'Estado', 'Acciones']}
                emptyMessage={
                  brokers.length === 0 ? 'Todavía no hay corredores en la empresa.' : undefined
                }
              >
                {brokers.map((broker) => (
                  <TableRow key={broker.id}>
                    <TableCell>
                      <p className="font-medium">{broker.full_name}</p>
                      <p className="text-xs text-slate-500">{broker.email}</p>
                      {broker.job_title && (
                        <p className="text-xs text-slate-500">{broker.job_title}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      {broker.creci} · {broker.creci_state}
                    </TableCell>
                    <TableCell>
                      {broker.specialties.length === 0
                        ? '—'
                        : broker.specialties
                            .map((s) => specialtyLabel.get(s) ?? s)
                            .join(', ')}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadge[broker.status]}>
                        {BROKER_STATUS_LABELS[broker.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          to={`/corredores/${broker.id}`}
                          className="text-sm font-medium text-emerald-700 hover:underline"
                        >
                          Ver ficha
                        </Link>
                        {isAdmin && (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => openEdit(broker)}>
                              Editar
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({
                                  broker,
                                  status: broker.status === 'active' ? 'inactive' : 'active',
                                })
                              }
                            >
                              {broker.status === 'active' ? 'Desactivar' : 'Activar'}
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Editar corredor' : 'Nuevo corredor'}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
      >
        <BrokerForm
          broker={editing}
          availableProfiles={profilesQuery.data ?? []}
          onSubmit={async (values) => {
            await saveMutation.mutateAsync(values);
          }}
          onCancel={() => {
            setModalOpen(false);
            setEditing(null);
          }}
        />
      </Modal>
    </RequireRole>
  );
}
