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

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar lembretes.</Alert>;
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
        <h1 className="text-2xl font-bold text-slate-900">Lembretes</h1>
        <p className="mt-1 text-sm text-slate-500">
          Confirmações de visita, vencimentos de aluguel e contratos a vencer. Os lembretes são gerados
          a partir dos dados reais e somente para contatos com consentimento de WhatsApp; a mensagem de WhatsApp é
          enfileirada à parte a partir da caixa de entrada e nunca é enviada sem consentimento.
        </p>
      </div>

      <Card>
        <CardBody className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Gerar lembretes a partir dos dados</h2>
          <p className="text-sm text-slate-600">
            Busca aluguéis vencidos ou a vencer em 3 dias, visitas nas próximas 24 horas e contratos que
            vencem em 30 dias. Não duplica lembretes pendentes que já existam para a mesma entidade.
          </p>
          <Button loading={generate.isPending} onClick={() => generate.mutate()}>
            Gerar lembretes pendentes
          </Button>
          {generate.isSuccess && (
            <Alert variant="success">
              Lembretes criados: {generate.data.created}. Omitidos sem consentimento:{' '}
              {generate.data.skippedNoConsent}. Omitidos por duplicidade: {generate.data.skippedDuplicate}.
            </Alert>
          )}
          {generate.isError && <Alert variant="error">{generate.error.message}</Alert>}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Novo lembrete</h2>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Título">
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex.: Confirmar visita ao apartamento APT-9001"
              />
            </Field>
            <Field label="Mensagem (opcional)">
              <Textarea value={message} onChange={(event) => setMessage(event.target.value)} />
            </Field>
            <Field label="Lembrar em">
              <Input
                type="datetime-local"
                value={remindAt}
                onChange={(event) => setRemindAt(event.target.value)}
              />
            </Field>
            {create.isError && <Alert variant="error">{create.error.message}</Alert>}
            <Button type="submit" loading={create.isPending} disabled={!title.trim() || !remindAt}>
              Criar lembrete
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Lembretes da empresa</h2>
          {isLoading && <p className="text-sm text-slate-500">Carregando lembretes…</p>}
          {isError && <Alert variant="error">Não foi possível carregar os lembretes: {error.message}</Alert>}
          {!isLoading && !isError && (!reminders || reminders.length === 0) && (
            <p className="text-sm text-slate-500">
              Ainda não há lembretes. Gere os pendentes a partir dos dados ou crie um manualmente.
            </p>
          )}
          {reminders && reminders.length > 0 && (
            <Table headers={['Lembrar em', 'Título', 'Mensagem', 'Estado', 'Ações']}>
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
                          Concluir
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={snooze.isPending}
                          onClick={() => snoozeOneDay(reminder.id)}
                        >
                          Adiar 1 dia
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
