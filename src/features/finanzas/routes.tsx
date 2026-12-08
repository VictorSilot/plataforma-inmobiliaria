import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { FinanceDashboardPage } from './pages/FinanceDashboardPage';
import { MovementsListPage } from './pages/MovementsListPage';
import { TransactionFormPage } from './pages/TransactionFormPage';
import { PayablesReceivablesPage } from './pages/PayablesReceivablesPage';
import { ReconciliationPage } from './pages/ReconciliationPage';
import { ReportsPage } from './pages/ReportsPage';

/**
 * Módulo de finanzas y administración (Etapa 12).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * La ruta estática (/movimientos/nuevo) va antes que las dinámicas.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/finanzas', element: <FinanceDashboardPage /> },
  { path: '/finanzas/movimientos', element: <MovementsListPage /> },
  { path: '/finanzas/movimientos/nuevo', element: <TransactionFormPage /> },
  { path: '/finanzas/cuentas', element: <PayablesReceivablesPage /> },
  { path: '/finanzas/conciliacion', element: <ReconciliationPage /> },
  { path: '/finanzas/reportes', element: <ReportsPage /> },
];

export const navItems: NavItem[] = [
  {
    to: '/finanzas',
    label: 'Finanzas',
    roles: ['admin', 'financial'],
  },
];
