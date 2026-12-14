import { useState } from 'react';
import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { errorMessage, formatDateTime } from '@/lib/utils';
import {
  useMarcarComoLida,
  useMarcarTodasComoLidas,
  useNotificacoes,
  usePreferenciasNotificacao,
  useSalvarPreferenciaNotificacao,
} from '../hooks';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_FILTERS,
  NOTIFICATION_STATUS_LABELS,
  NOTIFICATION_TYPE_LABELS,
  contarNaoLidas,
  filtrarNotificacoes,
  resolverPreferencia,
  type NotificationFilter,
} from '../logic';
import type { NotificationChannel, NotificationType } from '../types';

/**
 * Centro de notificações (seção 18): lista as notificações do usuário
 * (tabela `notifications`, migração 015), permite marcar como lida e
 * ajustar as preferências por canal × categoria
 * (`notification_preferences`, migração 018).
 *
 * Nota honesta exibida na tela: só o canal interno entrega hoje.
 * E-mail e WhatsApp requerem integração e credenciais ainda não
 * configuradas; a preferência é guardada, mas nada é enviado.
 */

function Interruptor({
  ligado,
  rotulo,
  disabled,
  onAlternar,
}: {
  ligado: boolean;
  rotulo: string;
  disabled?: boolean;
  onAlternar: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={disabled}
      onClick={onAlternar}
      className={
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ' +
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ' +
        'disabled:cursor-not-allowed disabled:opacity-50 ' +
        (ligado ? 'bg-emerald-700' : 'bg-slate-300')
      }
    >
      <span
        aria-hidden="true"
        className={
          'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ' +
          (ligado ? 'translate-x-5' : 'translate-x-0.5')
        }
      />
    </button>
  );
}

export function NotificationsPage() {
  const { companyId, isLoading: empresaCarregando } = useCurrentCompany();
  const { user, isLoading: usuarioCarregando } = useCurrentUser();
  const userId = user?.id ?? null;
  const [filtro, setFiltro] = useState<NotificationFilter>('todas');

  const notificacoesQuery = useNotificacoes(companyId, userId);
  const preferenciasQuery = usePreferenciasNotificacao(companyId, userId);
  const marcarLida = useMarcarComoLida(companyId, userId);
  const marcarTodas = useMarcarTodasComoLidas(companyId, userId);
  const salvarPreferencia = useSalvarPreferenciaNotificacao(companyId, userId);

  const notificacoes = notificacoesQuery.data ?? [];
  const preferencias = preferenciasQuery.data ?? [];
  const naoLidas = contarNaoLidas(notificacoes);
  const visiveis = filtrarNotificacoes(notificacoes, filtro);

  const alternarPreferencia = (
    channel: NotificationChannel,
    category: NotificationType,
    atual: boolean,
  ) => {
    salvarPreferencia.mutate({ channel, category, isEnabled: !atual });
  };

  if (empresaCarregando || usuarioCarregando) {
    return <p className="text-sm text-slate-500">Carregando notificações…</p>;
  }

  if (!companyId || !userId) {
    return (
      <Alert variant="warning" title="Sem empresa vinculada">
        Sua conta ainda não está vinculada a uma empresa, então não há notificações para mostrar.
      </Alert>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Notificações</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {naoLidas === 0
              ? 'Nenhuma notificação não lida.'
              : `${naoLidas} ${naoLidas === 1 ? 'notificação não lida' : 'notificações não lidas'}.`}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={naoLidas === 0}
          loading={marcarTodas.isPending}
          onClick={() => marcarTodas.mutate()}
        >
          Marcar todas como lidas
        </Button>
      </div>

      {(notificacoesQuery.error || marcarLida.error || marcarTodas.error) && (
        <Alert variant="error" title="Não foi possível carregar ou atualizar as notificações">
          {errorMessage(notificacoesQuery.error ?? marcarLida.error ?? marcarTodas.error)}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Suas notificações"
          subtitle="Avisos internos da plataforma para você nesta empresa."
          actions={
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar notificações">
              {NOTIFICATION_FILTERS.map((opcao) => (
                <Button
                  key={opcao.value}
                  size="sm"
                  variant={filtro === opcao.value ? 'primary' : 'ghost'}
                  aria-pressed={filtro === opcao.value}
                  onClick={() => setFiltro(opcao.value)}
                >
                  {opcao.label}
                </Button>
              ))}
            </div>
          }
        />
        <div>
          {notificacoesQuery.isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Carregando…</p>
          ) : visiveis.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {filtro === 'nao_lidas'
                ? 'Nada por aqui: nenhuma notificação não lida.'
                : 'Nenhuma notificação para mostrar.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visiveis.map((notificacao) => (
                <li
                  key={notificacao.id}
                  className={
                    'flex flex-wrap items-start justify-between gap-3 px-5 py-4 ' +
                    (notificacao.status === 'unread' ? 'bg-emerald-50/60' : '')
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={
                          'text-sm text-slate-900 ' +
                          (notificacao.status === 'unread' ? 'font-semibold' : 'font-medium')
                        }
                      >
                        {notificacao.title}
                      </p>
                      <Badge variant={notificacao.status === 'unread' ? 'success' : 'default'}>
                        {NOTIFICATION_STATUS_LABELS[notificacao.status]}
                      </Badge>
                      <Badge variant="info">{NOTIFICATION_TYPE_LABELS[notificacao.type]}</Badge>
                    </div>
                    {notificacao.message && (
                      <p className="mt-1 text-sm text-slate-600">{notificacao.message}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-400">
                      {formatDateTime(notificacao.created_at)}
                    </p>
                  </div>
                  {notificacao.status === 'unread' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={marcarLida.isPending && marcarLida.variables === notificacao.id}
                      onClick={() => marcarLida.mutate(notificacao.id)}
                    >
                      Marcar como lida
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Preferências de notificação"
          subtitle="Escolha por categoria e canal. Sem ajuste gravado, o padrão é ativado."
        />
        <CardBody className="flex flex-col gap-4">
          <Alert variant="info" title="Só o canal interno está ativo">
            E-mail e WhatsApp requerem integração e credenciais ainda não configuradas. Você pode
            deixar a preferência guardada para quando forem ativados, mas por enquanto nenhum
            e-mail ou mensagem de WhatsApp é enviado — os avisos aparecem apenas aqui, na
            plataforma.
          </Alert>

          {(preferenciasQuery.error || salvarPreferencia.error) && (
            <Alert variant="error" title="Não foi possível carregar ou salvar as preferências">
              {errorMessage(preferenciasQuery.error ?? salvarPreferencia.error)}
            </Alert>
          )}

          {preferenciasQuery.isLoading ? (
            <p className="text-sm text-slate-500">Carregando preferências…</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left">
                    <th scope="col" className="py-2 pr-3 font-medium text-slate-700">
                      Categoria
                    </th>
                    {NOTIFICATION_CHANNELS.map((canal) => (
                      <th
                        key={canal.value}
                        scope="col"
                        className="px-3 py-2 text-center font-medium text-slate-700"
                      >
                        <span className="flex flex-col items-center gap-1">
                          {canal.label}
                          <Badge variant={canal.ativo ? 'success' : 'warning'}>
                            {canal.ativo ? 'Ativo' : 'Requer integração'}
                          </Badge>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {NOTIFICATION_CATEGORIES.map((categoria) => (
                    <tr key={categoria.value}>
                      <th scope="row" className="py-3 pr-3 text-left font-normal text-slate-800">
                        {categoria.label}
                      </th>
                      {NOTIFICATION_CHANNELS.map((canal) => {
                        const ligado = resolverPreferencia(
                          preferencias,
                          canal.value,
                          categoria.value,
                        );
                        return (
                          <td key={canal.value} className="px-3 py-3 text-center">
                            <Interruptor
                              ligado={ligado}
                              rotulo={`${categoria.label} por ${canal.label}: ${ligado ? 'ativado' : 'desativado'}`}
                              disabled={salvarPreferencia.isPending}
                              onAlternar={() =>
                                alternarPreferencia(canal.value, categoria.value, ligado)
                              }
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <ul className="flex flex-col gap-1 text-xs text-slate-500">
            {NOTIFICATION_CHANNELS.map((canal) => (
              <li key={canal.value}>
                <span className="font-medium text-slate-700">{canal.label}:</span> {canal.descricao}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
