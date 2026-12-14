import type {
  AppNotification,
  NotificationChannel,
  NotificationPreference,
  NotificationStatus,
  NotificationType,
} from './types';

/**
 * Lógica pura do centro de notificações (seção 18): categorias, canais,
 * resolução de preferências e filtros da lista. Sem acesso ao Supabase,
 * para poder ser testada isoladamente (logic.test.ts).
 *
 * HONESTIDADE SOBRE OS CANAIS: hoje só o canal `interno` entrega alguma
 * coisa (a própria lista de notificações na plataforma). E-mail e
 * WhatsApp NÃO têm integração nem credenciais configuradas: a preferência
 * pode ser guardada para o futuro, mas ligar o interruptor não envia
 * nada. A tela diz isso explicitamente.
 */

/** Categorias de preferência = valores de notification_type (migração 015). */
export const NOTIFICATION_CATEGORIES: Array<{ value: NotificationType; label: string }> = [
  { value: 'task', label: 'Tarefas' },
  { value: 'payment', label: 'Pagamentos' },
  { value: 'contract', label: 'Contratos' },
  { value: 'visit', label: 'Visitas' },
  { value: 'case', label: 'Processos / perícias' },
  { value: 'system', label: 'Sistema' },
  { value: 'other', label: 'Outras' },
];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = Object.fromEntries(
  NOTIFICATION_CATEGORIES.map((category) => [category.value, category.label]),
) as Record<NotificationType, string>;

export interface NotificationChannelInfo {
  value: NotificationChannel;
  label: string;
  /** true só para o canal que realmente entrega hoje (interno). */
  ativo: boolean;
  /** Explicação honesta exibida na tela. */
  descricao: string;
}

export const NOTIFICATION_CHANNELS: NotificationChannelInfo[] = [
  {
    value: 'interno',
    label: 'Interno (na plataforma)',
    ativo: true,
    descricao: 'Ativo: as notificações aparecem nesta tela.',
  },
  {
    value: 'email',
    label: 'E-mail',
    ativo: false,
    descricao:
      'Requer integração e credenciais de envio de e-mail, ainda não configuradas. ' +
      'A preferência fica guardada, mas nenhum e-mail é enviado por enquanto.',
  },
  {
    value: 'whatsapp',
    label: 'WhatsApp',
    ativo: false,
    descricao:
      'Requer integração e credenciais do WhatsApp, ainda não configuradas. ' +
      'A preferência fica guardada, mas nenhuma mensagem é enviada por enquanto.',
  },
];

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  unread: 'Não lida',
  read: 'Lida',
  archived: 'Arquivada',
};

/**
 * Valor efetivo de uma preferência.
 *
 * Sem linha em `notification_preferences`, o padrão é ATIVADO (modelo
 * opt-out, coerente com o DEFAULT true de is_enabled na migração 018):
 * o usuário só desliga o que não quer receber.
 */
export function resolverPreferencia(
  preferencias: NotificationPreference[],
  channel: NotificationChannel,
  category: string,
): boolean {
  const linha = preferencias.find(
    (pref) => pref.channel === channel && pref.category === category,
  );
  return linha ? linha.is_enabled : true;
}

export interface PreferenceCell {
  channel: NotificationChannel;
  category: NotificationType;
  isEnabled: boolean;
  /** O canal entrega de verdade hoje? (só o interno) */
  canalAtivo: boolean;
}

/** Matriz completa categoria × canal para montar os interruptores da tela. */
export function montarMatrizPreferencias(
  preferencias: NotificationPreference[],
): PreferenceCell[] {
  const celulas: PreferenceCell[] = [];
  for (const categoria of NOTIFICATION_CATEGORIES) {
    for (const canal of NOTIFICATION_CHANNELS) {
      celulas.push({
        channel: canal.value,
        category: categoria.value,
        isEnabled: resolverPreferencia(preferencias, canal.value, categoria.value),
        canalAtivo: canal.ativo,
      });
    }
  }
  return celulas;
}

export type NotificationFilter = 'todas' | 'nao_lidas' | 'lidas';

export const NOTIFICATION_FILTERS: Array<{ value: NotificationFilter; label: string }> = [
  { value: 'todas', label: 'Todas' },
  { value: 'nao_lidas', label: 'Não lidas' },
  { value: 'lidas', label: 'Lidas' },
];

/** Aplica o filtro da lista. Arquivadas só aparecem em "Todas". */
export function filtrarNotificacoes(
  notificacoes: AppNotification[],
  filtro: NotificationFilter,
): AppNotification[] {
  if (filtro === 'nao_lidas') return notificacoes.filter((n) => n.status === 'unread');
  if (filtro === 'lidas') return notificacoes.filter((n) => n.status === 'read');
  return notificacoes;
}

export function contarNaoLidas(notificacoes: AppNotification[]): number {
  return notificacoes.filter((n) => n.status === 'unread').length;
}
