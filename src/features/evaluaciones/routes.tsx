import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const ValuationsListPage = lazyPage(() => import('./pages/ValuationsListPage'), 'ValuationsListPage');
const ValuationFormPage = lazyPage(() => import('./pages/ValuationFormPage'), 'ValuationFormPage');
const ValuationDetailPage = lazyPage(() => import('./pages/ValuationDetailPage'), 'ValuationDetailPage');
const ComparablesPage = lazyPage(() => import('./pages/ComparablesPage'), 'ComparablesPage');
const PtamPage = lazyPage(() => import('./pages/PtamPage'), 'PtamPage');

/**
 * Módulo de avaliações imobiliárias e PTAM (Etapa 10).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 * Os caminhos estáticos (/evaluaciones/nueva, /evaluaciones/comparables)
 * vão antes que os dinâmicos /evaluaciones/:id para que não se
 * confundam.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/evaluaciones', element: <ValuationsListPage /> },
  { path: '/evaluaciones/nueva', element: <ValuationFormPage /> },
  { path: '/evaluaciones/comparables', element: <ComparablesPage /> },
  { path: '/evaluaciones/:id', element: <ValuationDetailPage /> },
  { path: '/evaluaciones/:id/ptam', element: <PtamPage /> },
];

export const navItems: NavItem[] = [
  { to: '/evaluaciones', label: 'Avaliações', roles: ['admin', 'assistant', 'broker', 'appraiser'] },
  {
    to: '/evaluaciones/comparables',
    label: 'Comparáveis',
    roles: ['admin', 'assistant', 'broker', 'appraiser'],
  },
];
