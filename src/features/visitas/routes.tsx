import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { VisitsPage } from './pages/VisitsPage';
import { VisitFormPage } from './pages/VisitFormPage';
import { VisitDetailPage } from './pages/VisitDetailPage';
import { VisitHistoryPage } from './pages/VisitHistoryPage';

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
