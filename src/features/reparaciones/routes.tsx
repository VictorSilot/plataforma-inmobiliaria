import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { RepairsListPage } from './pages/RepairsListPage';
import { RepairFormPage } from './pages/RepairFormPage';
import { RepairDetailPage } from './pages/RepairDetailPage';

/**
 * Módulo de reparaciones, inversiones y reembolsos (Etapa 9).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * La ruta estática (/nueva) va antes que la dinámica (/:id) para que
 * no se confunda.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/reparaciones', element: <RepairsListPage /> },
  { path: '/reparaciones/nueva', element: <RepairFormPage /> },
  { path: '/reparaciones/:id', element: <RepairDetailPage /> },
];

export const navItems: NavItem[] = [
  {
    to: '/reparaciones',
    label: 'Reparaciones',
    roles: ['admin', 'assistant', 'broker', 'financial'],
  },
];
