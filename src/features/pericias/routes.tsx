import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { CasesListPage } from './pages/CasesListPage';
import { CaseDetailPage } from './pages/CaseDetailPage';
import { CaseFormPage } from './pages/CaseFormPage';
import { LaudoPage } from './pages/LaudoPage';

/**
 * Módulo de pericias judiciales (Etapa 11).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/pericias/nuevo) las resuelve React Router antes
 * que las dinámicas /pericias/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/pericias', element: <CasesListPage /> },
  { path: '/pericias/nuevo', element: <CaseFormPage /> },
  { path: '/pericias/:id', element: <CaseDetailPage /> },
  { path: '/pericias/:id/editar', element: <CaseFormPage /> },
  { path: '/pericias/:id/laudo', element: <LaudoPage /> },
];

export const navItems: NavItem[] = [{ to: '/pericias', label: 'Pericias' }];
