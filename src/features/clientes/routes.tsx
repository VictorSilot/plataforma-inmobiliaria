import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { ClientsListPage } from './pages/ClientsListPage';
import { ClientDetailPage } from './pages/ClientDetailPage';
import { ClientFormPage } from './pages/ClientFormPage';
import { ConsentsPage } from './pages/ConsentsPage';

/**
 * Módulo CRM / clientes (Etapa 3).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/clientes/nuevo, /clientes/consentimientos) las
 * resuelve React Router antes que la dinámica /clientes/:id.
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
  { to: '/clientes/consentimientos', label: 'Consentimientos LGPD' },
];
