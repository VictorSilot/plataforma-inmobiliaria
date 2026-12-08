import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { ValuationsListPage } from './pages/ValuationsListPage';
import { ValuationFormPage } from './pages/ValuationFormPage';
import { ValuationDetailPage } from './pages/ValuationDetailPage';
import { ComparablesPage } from './pages/ComparablesPage';
import { PtamPage } from './pages/PtamPage';

/**
 * Módulo de evaluaciones inmobiliarias y PTAM (Etapa 10).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/evaluaciones/nueva, /evaluaciones/comparables)
 * van antes que las dinámicas /evaluaciones/:id para que no se
 * confundan.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/evaluaciones', element: <ValuationsListPage /> },
  { path: '/evaluaciones/nueva', element: <ValuationFormPage /> },
  { path: '/evaluaciones/comparables', element: <ComparablesPage /> },
  { path: '/evaluaciones/:id', element: <ValuationDetailPage /> },
  { path: '/evaluaciones/:id/ptam', element: <PtamPage /> },
];

export const navItems: NavItem[] = [
  { to: '/evaluaciones', label: 'Evaluaciones', roles: ['admin', 'assistant', 'broker', 'appraiser'] },
  {
    to: '/evaluaciones/comparables',
    label: 'Comparables',
    roles: ['admin', 'assistant', 'broker', 'appraiser'],
  },
];
