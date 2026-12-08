import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useDispatchMessage, useMessages, useWhatsAppStatus } from '../hooks';
import {
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_DIRECTION_LABELS,
  MESSAGE_STATUS_BADGE_VARIANT,
  MESSAGE_STATUS_LABELS,
  type Message,
} from '../types';

export function InboxPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: messages, isLoading, isError, error } = useMessages(companyId);
  const { data: status } = useWhatsAppStatus();
  const dispatch = useDispatchMessage(companyId as string);

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar WhatsApp.</Alert>;
  }

  const canDispatch = (message: Message) => message.direction === 'outbound' && message.status === 'queued';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Bandeja de WhatsApp</h1>
        <p className="mt-1 text-sm text-slate-500">
          Mensajes entrantes y salientes de la empresa, con su estado real. Ningún mensaje se envía sin
          consentimiento registrado del contacto.
        </p>
      </div>

      {status && !status.configured ? (
        <Alert variant="warning" title="Modo simulación">
          WhatsApp Business no está configurado: no hay cuenta de Meta verificada ni credenciales (decisión
          pendiente de Victor). Los mensajes salientes se guardan en la cola con el estado{' '}
          <strong>SIMULADO</strong> y <strong>nunca se envían</strong> a ningún número. Cuando se configure la
          cuenta, los mensajes en cola podrán enviarse de verdad.
        </Alert>
      ) : (
        <Alert variant="success" title="WhatsApp configurado">
          La cuenta de WhatsApp Business está configurada (número {status?.phoneNumberId}). Los mensajes en cola
          pueden enviarse con el botón «Enviar ahora».
        </Alert>
      )}

      <Card>
        <CardBody>
          {isLoading && <p className="text-sm text-slate-500">Cargando mensajes…</p>}
          {isError && <Alert variant="error">No se pudieron cargar los mensajes: {error.message}</Alert>}
          {!isLoading && !isError && (!messages || messages.length === 0) && (
            <p className="text-sm text-slate-500">Todavía no hay mensajes registrados.</p>
          )}
          {messages && messages.length > 0 && (
            <Table headers={['Fecha', 'Dirección', 'Canal', 'Estado', 'Mensaje', 'Acción']}>
              {messages.map((message) => {
                const reason =
                  typeof message.metadata?.reason === 'string' ? message.metadata.reason : null;
                return (
                <TableRow key={message.id}>
                  <TableCell>{formatDateTime(message.created_at)}</TableCell>
                  <TableCell>{MESSAGE_DIRECTION_LABELS[message.direction]}</TableCell>
                  <TableCell>{MESSAGE_CHANNEL_LABELS[message.channel]}</TableCell>
                  <TableCell>
                    <Badge variant={MESSAGE_STATUS_BADGE_VARIANT[message.status]}>
                      {MESSAGE_STATUS_LABELS[message.status]}
                    </Badge>
                    {message.status === 'simulated' && (
                      <span className="mt-1 block text-xs text-amber-800">No enviado — simulación</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-md whitespace-pre-line text-sm text-slate-900">
                      {message.body}
                    </span>
                    {reason && <span className="mt-1 block text-xs text-slate-500">{reason}</span>}
                  </TableCell>
                  <TableCell>
                    {canDispatch(message) && (
                      <Button
                        size="sm"
                        loading={dispatch.isPending}
                        onClick={() => dispatch.mutate(message)}
                      >
                        Enviar ahora
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
                );
              })}
            </Table>
          )}
          {dispatch.isError && (
            <Alert variant="error" className="mt-4">
              No se pudo enviar el mensaje: {dispatch.error.message}
            </Alert>
          )}
        </CardBody>
      </Card>

      <Alert variant="info">
        La recepción de mensajes de WhatsApp por webhook todavía no está desplegada: hace falta la Edge Function
        `whatsapp-webhook` y la verificación de Meta (ver Etapa 15). Los mensajes entrantes que aparecen aquí
        fueron registrados a mano o desde el seed de pruebas.
      </Alert>
    </div>
  );
}
