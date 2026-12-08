import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Table, TableCell, TableRow, Textarea } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import {
  useCreateReminder,
  useGenerateReminders,
  useReminders,
  useSetReminderStatus,
  useSnoozeReminder,
} from '../hooks';
import { REMINDER_STATUS_LABELS } from '../types';

export function RemindersPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: reminders, isLoading, isError, error } = useReminders(companyId);
  const create = useCreateReminder(companyId as string);
  const setStatus = useSetReminderStatus(companyId as string);
  const snooze = useSnoozeReminder(companyId as string);
  const generate = useGenerateReminders(companyId as string);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [remindAt, setRemindAt] = useState('');

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar recordatorios.</Alert>;
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    create.mutate(
      { title, message, remindAt: new Date(remindAt).toISOString() },
      {
        onSuccess: () => {
          setTitle('');
          setMessage('');
          setRemindAt('');
        },
      },
    );
  };

  const snoozeOneDay = (reminderId: string) => {
    const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    snooze.mutate({ reminderId, until });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Recordatorios</h1>
        <p className="mt-1 text-sm text-slate-500">
          Confirmaciones de visita, vencimientos de alquiler y contratos por vencer. Los recordatorios se generan
          desde los datos reales y solo para contactos con consentimiento de WhatsApp; el mensaje de WhatsApp se
          encola aparte desde la bandeja y nunca se envía sin consentimiento.
        </p>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Generar recordatorios desde los datos</h2>
          <p className="text-sm text-slate-600">
            Busca alquileres vencidos o por vencer en 3 días, visitas en las próximas 24 horas y contratos que
            vencen en 30 días. No duplica recordatorios pendientes que ya existan para la misma entidad.
          </p>
          <Button loading={generate.isPending} onClick={() => generate.mutate()}>
            Generar recordatorios pendientes
          </Button>
          {generate.isSuccess && (
            <Alert variant="success">
              Recordatorios creados: {generate.data.created}. Omitidos sin consentimiento:{' '}
              {generate.data.skippedNoConsent}. Omitidos por duplicado: {generate.data.skippedDuplicate}.
            </Alert>
          )}
          {generate.isError && <Alert variant="error">{generate.error.message}</Alert>}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Nuevo recordatorio</h2>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Título">
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ej.: Confirmar visita al apartamento APT-9001"
              />
            </Field>
            <Field label="Mensaje (opcional)">
              <Textarea value={message} onChange={(event) => setMessage(event.target.value)} />
            </Field>
            <Field label="Recordar el">
              <Input
                type="datetime-local"
                value={remindAt}
                onChange={(event) => setRemindAt(event.target.value)}
              />
            </Field>
            {create.isError && <Alert variant="error">{create.error.message}</Alert>}
            <Button type="submit" loading={create.isPending} disabled={!title.trim() || !remindAt}>
              Crear recordatorio
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Recordatorios de la empresa</h2>
          {isLoading && <p className="text-sm text-slate-500">Cargando recordatorios…</p>}
          {isError && <Alert variant="error">No se pudieron cargar los recordatorios: {error.message}</Alert>}
          {!isLoading && !isError && (!reminders || reminders.length === 0) && (
            <p className="text-sm text-slate-500">
              Todavía no hay recordatorios. Genera los pendientes desde los datos o crea uno manual.
            </p>
          )}
          {reminders && reminders.length > 0 && (
            <Table headers={['Recordar el', 'Título', 'Mensaje', 'Estado', 'Acciones']}>
              {reminders.map((reminder) => (
                <TableRow key={reminder.id}>
                  <TableCell>{formatDateTime(reminder.remind_at)}</TableCell>
                  <TableCell>{reminder.title}</TableCell>
                  <TableCell>
                    <span className="block max-w-md text-sm text-slate-900">{reminder.message ?? '—'}</span>
                    {reminder.related_entity_type && (
                      <span className="mt-1 block text-xs text-slate-500">
                        Vinculado a: {reminder.related_entity_type}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={reminder.status === 'pending' ? 'info' : reminder.status === 'done' ? 'success' : 'default'}>
                      {REMINDER_STATUS_LABELS[reminder.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {reminder.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          loading={setStatus.isPending}
                          onClick={() => setStatus.mutate({ reminderId: reminder.id, status: 'done' })}
                        >
                          Completar
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={snooze.isPending}
                          onClick={() => snoozeOneDay(reminder.id)}
                        >
                          Posponer 1 día
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          loading={setStatus.isPending}
                          onClick={() => setStatus.mutate({ reminderId: reminder.id, status: 'cancelled' })}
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
    </div>
  );
}
