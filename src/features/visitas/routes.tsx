import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const VisitsPage = lazyPage(() => import('./pages/VisitsPage'), 'VisitsPage');
const VisitFormPage = lazyPage(() => import('./pages/VisitFormPage'), 'VisitFormPage');
const VisitDetailPage = lazyPage(() => import('./pages/VisitDetailPage'), 'VisitDetailPage');
const VisitHistoryPage = lazyPage(() => import('./pages/VisitHistoryPage'), 'VisitHistoryPage');

/**
 * Módulo de visitas (Etapa 5).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 * As rotas estáticas (/nueva, /historial) vão antes da dinâmica
 * (/:id) para não se confundirem.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/visitas', element: <VisitsPage /> },
  { path: '/visitas/nueva', element: <VisitFormPage /> },
  { path: '/visitas/historial', element: <VisitHistoryPage /> },
  { path: '/visitas/:id', element: <VisitDetailPage /> },
  { path: '/visitas/:id/editar', element: <VisitFormPage /> },
];

export const navItems: NavItem[] = [
  { to: '/visitas', label: 'Visitas', roles: ['admin', 'assistant', 'broker'] },
  { to: '/visitas/historial', label: 'Histórico de visitas', roles: ['admin', 'assistant', 'broker'] },
];
