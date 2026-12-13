import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { CasesListPage } from './pages/CasesListPage';
import { CaseDetailPage } from './pages/CaseDetailPage';
import { CaseFormPage } from './pages/CaseFormPage';
import { LaudoPage } from './pages/LaudoPage';

/**
 * Módulo de perícias judiciais (Etapa 11).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 * As caminhos estáticas (/pericias/nuevo) as resolve React Router antes
 * que as dinâmicas /pericias/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/pericias', element: <CasesListPage /> },
  { path: '/pericias/nuevo', element: <CaseFormPage /> },
  { path: '/pericias/:id', element: <CaseDetailPage /> },
  { path: '/pericias/:id/editar', element: <CaseFormPage /> },
  { path: '/pericias/:id/laudo', element: <LaudoPage /> },
];

export const navItems: NavItem[] = [{ to: '/pericias', label: 'Perícias' }];
