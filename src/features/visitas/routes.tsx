import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { VisitsPage } from './pages/VisitsPage';
import { VisitFormPage } from './pages/VisitFormPage';
import { VisitDetailPage } from './pages/VisitDetailPage';
import { VisitHistoryPage } from './pages/VisitHistoryPage';

/**
 * Módulo de visitas (Etapa 5).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/nueva, /historial) van antes que la dinámica
 * (/:id) para que no se confundan.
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
  { to: '/visitas/historial', label: 'Historial de visitas', roles: ['admin', 'assistant', 'broker'] },
];
