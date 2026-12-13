import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { InspectionsListPage } from './pages/InspectionsListPage';
import { InspectionFormPage } from './pages/InspectionFormPage';
import { InspectionDetailPage } from './pages/InspectionDetailPage';
import { ComparisonPage } from './pages/ComparisonPage';
import { ReportPage } from './pages/ReportPage';

/**
 * Módulo de vistorias (Etapa 8).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 * Os caminhos estáticos (/nuevo) vão antes que os dinâmicos (/:id) para
 * que não se confundam. O comparador leva os dois ids no caminho
 * (entrada primeiro, saída depois).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/vistorias', element: <InspectionsListPage /> },
  { path: '/vistorias/nuevo', element: <InspectionFormPage /> },
  { path: '/vistorias/comparar/:entryId/:exitId', element: <ComparisonPage /> },
  { path: '/vistorias/:id/informe', element: <ReportPage /> },
  { path: '/vistorias/:id/editar', element: <InspectionFormPage /> },
  { path: '/vistorias/:id', element: <InspectionDetailPage /> },
];

export const navItems: NavItem[] = [
  { to: '/vistorias', label: 'Vistorias', roles: ['admin', 'assistant', 'broker', 'appraiser'] },
];
