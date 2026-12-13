import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { RepairsListPage } from './pages/RepairsListPage';
import { RepairFormPage } from './pages/RepairFormPage';
import { RepairDetailPage } from './pages/RepairDetailPage';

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
