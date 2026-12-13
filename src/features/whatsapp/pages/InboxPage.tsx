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

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para gerenciar o WhatsApp.</Alert>;
  }

  const canDispatch = (message: Message) => message.direction === 'outbound' && message.status === 'queued';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Caixa de entrada do WhatsApp</h1>
        <p className="mt-1 text-sm text-slate-500">
          Mensagens recebidas e enviadas da empresa, com seu estado real. Nenhuma mensagem é enviada sem
          consentimento registrado do contato.
        </p>
      </div>

      {status && !status.configured ? (
        <Alert variant="warning" title="Modo simulação">
          O WhatsApp Business não está configurado: não há conta da Meta verificada nem credenciais (decisão
          pendente de Victor). As mensagens de saída são salvas na fila com o estado{' '}
          <strong>SIMULADO</strong> e <strong>nunca são enviadas</strong> para nenhum número. Quando a conta for
          configurada, as mensagens na fila poderão ser enviadas de verdade.
        </Alert>
      ) : (
        <Alert variant="success" title="WhatsApp configurado">
          A conta do WhatsApp Business está configurada (número {status?.phoneNumberId}). As mensagens na fila
          podem ser enviadas com o botão «Enviar agora».
        </Alert>
      )}

      <Card>
        <CardBody>
          {isLoading && <p className="text-sm text-slate-500">Carregando mensagens…</p>}
          {isError && <Alert variant="error">Não foi possível carregar as mensagens: {error.message}</Alert>}
          {!isLoading && !isError && (!messages || messages.length === 0) && (
            <p className="text-sm text-slate-500">Ainda não há mensagens registradas.</p>
          )}
          {messages && messages.length > 0 && (
            <Table headers={['Data', 'Direção', 'Canal', 'Estado', 'Mensagem', 'Ação']}>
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
                      <span className="mt-1 block text-xs text-amber-800">Não enviada — simulação</span>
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
                        Enviar agora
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
              Não foi possível enviar a mensagem: {dispatch.error.message}
            </Alert>
          )}
        </CardBody>
      </Card>

      <Alert variant="info">
        O recebimento de mensagens do WhatsApp por webhook ainda não foi implantado: é preciso a Edge Function
        `whatsapp-webhook` e a verificação da Meta (ver Etapa 15). As mensagens de entrada que aparecem aqui
        foram registradas manualmente ou a partir do seed de testes.
      </Alert>
    </div>
  );
}
