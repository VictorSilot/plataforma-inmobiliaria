import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Table, TableCell, TableRow } from '@/components/ui';
import { errorMessage, formatDate } from '@/lib/utils';
import {
  CAPTURE_EXCLUSIVITY_LABELS,
  CAPTURE_STATUS_LABELS,
  type CaptureStatus,
} from '../types';
import { createCapture, listCaptures, updateCaptureStatus } from '../services/captures';
import type { CaptureFormValues } from '../services/schemas';
import { CaptureForm } from '../components/CaptureForm';

const CAPTURE_STATUS_BADGE: Record<CaptureStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  active: 'success',
  expired: 'warning',
  cancelled: 'danger',
  converted: 'info',
  pending_signature: 'warning',
};

/** Lista de captaciones con creación y cambio de estado. */
export function CapturesPage() {
  const { company, companyId } = useCurrentCompany();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const capturesQuery = useQuery({
    queryKey: ['captures', companyId],
    queryFn: () => listCaptures(companyId as string),
    enabled: Boolean(companyId),
  });
  const captures = capturesQuery.data ?? [];

  const createMutation = useMutation({
    mutationFn: (values: CaptureFormValues) =>
      createCapture(companyId as string, {
        property_id: values.property_id,
        broker_id: values.broker_id,
        owner_id: values.owner_id,
        capture_date: values.capture_date,
        start_date: values.start_date || null,
        end_date: values.end_date || null,
        exclusivity: values.exclusivity,
        commission_percent: values.commission_percent ?? null,
        terms: values.terms || null,
      }),
    onSuccess: () => {
      setMessage({ type: 'success', text: 'Captación creada correctamente.' });
      setFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['captures', companyId] });
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const statusMutation = useMutation({
    mutationFn: (input: { id: string; status: CaptureStatus }) =>
      updateCaptureStatus(companyId as string, input.id, input.status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['captures', companyId] });
    },
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Captaciones</h1>
          <p className="text-slate-600">
            {company?.trade_name ?? company?.legal_name ?? ''} · {captures.length} captación(es)
          </p>
        </div>
        <Button onClick={() => setFormOpen(true)}>Nueva captación</Button>
      </div>

      {message && (
        <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
      )}
      {capturesQuery.isError && (
        <Alert variant="error">No se pudieron cargar las captaciones.</Alert>
      )}

      <Card>
        <CardHeader
          title="Captaciones de la empresa"
          subtitle="Cada captación vincula un inmueble, su propietario y el corredor captador."
        />
        <CardBody className="px-0 py-0">
          {capturesQuery.isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Cargando…</p>
          ) : (
            <Table
              headers={['Inmueble', 'Propietario', 'Corredor', 'Fecha', 'Exclusividad', 'Comisión', 'Estado', 'Acciones']}
              emptyMessage={
                captures.length === 0
                  ? 'Todavía no hay captaciones. Crea la primera con «Nueva captación».'
                  : undefined
              }
            >
              {captures.map((capture) => (
                <TableRow key={capture.id}>
                  <TableCell>
                    <p className="font-medium">{capture.property_title ?? '—'}</p>
                    <p className="text-xs text-slate-500">{capture.property_code ?? ''}</p>
                  </TableCell>
                  <TableCell>{capture.owner_name ?? '—'}</TableCell>
                  <TableCell>{capture.broker_name ?? '—'}</TableCell>
                  <TableCell>{formatDate(capture.capture_date)}</TableCell>
                  <TableCell>{CAPTURE_EXCLUSIVITY_LABELS[capture.exclusivity]}</TableCell>
                  <TableCell>
                    {capture.commission_percent !== null ? `${capture.commission_percent} %` : 'No pactada'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={CAPTURE_STATUS_BADGE[capture.status]}>
                      {CAPTURE_STATUS_LABELS[capture.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {capture.status === 'active' && (
                      <div className="flex gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: capture.id, status: 'converted' })}
                        >
                          Convertir
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={statusMutation.isPending}
                          onClick={() => statusMutation.mutate({ id: capture.id, status: 'cancelled' })}
                        >
                          Cancelar
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>

      <Alert variant="info">
        El corredor captador se elige entre los usuarios de la empresa con el rol{' '}
        <strong>corredor</strong>. La tabla de corredores (<code>brokers</code>, con CRECI) llega
        en la Etapa 5; entonces el campo <code>captures.broker_id</code> apuntará a{' '}
        <code>brokers.id</code> en lugar de a <code>profiles.id</code>.
      </Alert>

      {companyId && (
        <CaptureForm
          companyId={companyId}
          open={formOpen}
          onClose={() => setFormOpen(false)}
          onSubmit={(values) => createMutation.mutate(values)}
          isSubmitting={createMutation.isPending}
        />
      )}
    </div>
  );
}
