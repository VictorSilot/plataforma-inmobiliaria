import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const FinanceDashboardPage = lazyPage(() => import('./pages/FinanceDashboardPage'), 'FinanceDashboardPage');
const MovementsListPage = lazyPage(() => import('./pages/MovementsListPage'), 'MovementsListPage');
const TransactionFormPage = lazyPage(() => import('./pages/TransactionFormPage'), 'TransactionFormPage');
const PayablesReceivablesPage = lazyPage(() => import('./pages/PayablesReceivablesPage'), 'PayablesReceivablesPage');
const ReconciliationPage = lazyPage(() => import('./pages/ReconciliationPage'), 'ReconciliationPage');
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportsPage');

/**
 * Módulo de finanças e administração (Etapa 12).
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 * A caminho estática (/movimientos/nuevo) vai antes que as dinâmicas.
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
    label: 'Finanças',
    roles: ['admin', 'financial'],
  },
];
