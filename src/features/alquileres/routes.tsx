import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const RentalsListPage = lazyPage(() => import('./pages/RentalsListPage'), 'RentalsListPage');
const RentalFormPage = lazyPage(() => import('./pages/RentalFormPage'), 'RentalFormPage');
const RentalDetailPage = lazyPage(() => import('./pages/RentalDetailPage'), 'RentalDetailPage');
const DueCalendarPage = lazyPage(() => import('./pages/DueCalendarPage'), 'DueCalendarPage');
const PaymentFormPage = lazyPage(() => import('./pages/PaymentFormPage'), 'PaymentFormPage');
const ReceiptPage = lazyPage(() => import('./pages/ReceiptPage'), 'ReceiptPage');
const SettlementsPage = lazyPage(() => import('./pages/SettlementsPage'), 'SettlementsPage');
const CommissionRulesPage = lazyPage(() => import('./pages/CommissionRulesPage'), 'CommissionRulesPage');

/**
 * Módulo de locações (Etapa 7).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 * As rotas estáticas (/nuevo, /vencimientos, /liquidaciones,
 * /reglas-comision) vêm antes das dinâmicas (/:id, /recibos/:id)
 * para não se confundirem.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/alquileres', element: <RentalsListPage /> },
  { path: '/alquileres/nuevo', element: <RentalFormPage /> },
  { path: '/alquileres/vencimientos', element: <DueCalendarPage /> },
  { path: '/alquileres/liquidaciones', element: <SettlementsPage /> },
  { path: '/alquileres/reglas-comision', element: <CommissionRulesPage /> },
  { path: '/alquileres/recibos/:receiptId', element: <ReceiptPage /> },
  { path: '/alquileres/:id', element: <RentalDetailPage /> },
  { path: '/alquileres/:id/pagar/:chargeId', element: <PaymentFormPage /> },
];

export const navItems: NavItem[] = [
  { to: '/alquileres', label: 'Locações', roles: ['admin', 'assistant', 'broker', 'financial'] },
  { to: '/alquileres/vencimientos', label: 'Vencimentos', roles: ['admin', 'assistant', 'broker', 'financial'] },
  { to: '/alquileres/liquidaciones', label: 'Repasses', roles: ['admin', 'assistant', 'financial'] },
  { to: '/alquileres/reglas-comision', label: 'Regras de comissão', roles: ['admin', 'financial'] },
];
