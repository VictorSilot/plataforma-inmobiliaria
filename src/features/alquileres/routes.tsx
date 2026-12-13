import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { RentalsListPage } from './pages/RentalsListPage';
import { RentalFormPage } from './pages/RentalFormPage';
import { RentalDetailPage } from './pages/RentalDetailPage';
import { DueCalendarPage } from './pages/DueCalendarPage';
import { PaymentFormPage } from './pages/PaymentFormPage';
import { ReceiptPage } from './pages/ReceiptPage';
import { SettlementsPage } from './pages/SettlementsPage';
import { CommissionRulesPage } from './pages/CommissionRulesPage';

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
