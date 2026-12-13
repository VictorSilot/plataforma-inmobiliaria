import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { FinanceDashboardPage } from './pages/FinanceDashboardPage';
import { MovementsListPage } from './pages/MovementsListPage';
import { TransactionFormPage } from './pages/TransactionFormPage';
import { PayablesReceivablesPage } from './pages/PayablesReceivablesPage';
import { ReconciliationPage } from './pages/ReconciliationPage';
import { ReportsPage } from './pages/ReportsPage';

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
