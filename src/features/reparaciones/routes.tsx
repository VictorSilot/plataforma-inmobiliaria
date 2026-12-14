import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const RepairsListPage = lazyPage(() => import('./pages/RepairsListPage'), 'RepairsListPage');
const RepairFormPage = lazyPage(() => import('./pages/RepairFormPage'), 'RepairFormPage');
const RepairDetailPage = lazyPage(() => import('./pages/RepairDetailPage'), 'RepairDetailPage');

/**
 * Módulo de reparações, investimentos e reembolsos (Etapa 9).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 * O caminho estático (/nueva) vai antes do dinâmico (/:id) para que
 * não se confunda.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/reparaciones', element: <RepairsListPage /> },
  { path: '/reparaciones/nueva', element: <RepairFormPage /> },
  { path: '/reparaciones/:id', element: <RepairDetailPage /> },
];

export const navItems: NavItem[] = [
  {
    to: '/reparaciones',
    label: 'Reparações',
    roles: ['admin', 'assistant', 'broker', 'financial'],
  },
];
