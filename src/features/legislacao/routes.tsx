import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const LegislacaoPage = lazyPage(() => import('./pages/LegislacaoPage'), 'LegislacaoPage');
const ProcedimentosPage = lazyPage(() => import('./pages/ProcedimentosPage'), 'ProcedimentosPage');
const ChecklistsPage = lazyPage(() => import('./pages/ChecklistsPage'), 'ChecklistsPage');

/**
 * Biblioteca jurídica + procedimentos + checklists (seções 24/25/26).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/legislacao', element: <LegislacaoPage /> },
  { path: '/legislacao/procedimentos', element: <ProcedimentosPage /> },
  { path: '/legislacao/checklists', element: <ChecklistsPage /> },
];

export const navItems: NavItem[] = [{ to: '/legislacao', label: 'Legislação' }];
