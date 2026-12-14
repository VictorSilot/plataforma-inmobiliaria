import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const ClientsListPage = lazyPage(() => import('./pages/ClientsListPage'), 'ClientsListPage');
const ClientDetailPage = lazyPage(() => import('./pages/ClientDetailPage'), 'ClientDetailPage');
const ClientFormPage = lazyPage(() => import('./pages/ClientFormPage'), 'ClientFormPage');
const ConsentsPage = lazyPage(() => import('./pages/ConsentsPage'), 'ConsentsPage');

/**
 * Módulo CRM / clientes (Etapa 3).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 * As rotas estáticas (/clientes/nuevo, /clientes/consentimientos) são
 * resolvidas pelo React Router antes da dinâmica /clientes/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/clientes', element: <ClientsListPage /> },
  { path: '/clientes/nuevo', element: <ClientFormPage /> },
  { path: '/clientes/consentimientos', element: <ConsentsPage /> },
  { path: '/clientes/:id', element: <ClientDetailPage /> },
  { path: '/clientes/:id/editar', element: <ClientFormPage /> },
];

export const navItems: NavItem[] = [
  { to: '/clientes', label: 'Clientes' },
  { to: '/clientes/consentimientos', label: 'Consentimentos LGPD' },
];
