import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage'), 'NotificationsPage');

/**
 * Módulo do centro de notificações (seção 18).
 * O caminho vai dentro do layout protegido (RequireAuth + menu).
 * Lista a tabela `notifications` (migração 015) e as preferências do
 * usuário em `notification_preferences` (migração 018). Só o canal
 * interno está ativo; e-mail/WhatsApp requerem integração e
 * credenciais ainda não configuradas.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/notificacoes', element: <NotificationsPage /> },
];

export const navItems: NavItem[] = [{ to: '/notificacoes', label: 'Notificações' }];
