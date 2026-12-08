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
 * Módulo de alquileres (Etapa 7).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/nuevo, /vencimientos, /liquidaciones,
 * /reglas-comision) van antes que las dinámicas (/:id, /recibos/:id)
 * para que no se confundan.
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
  { to: '/alquileres', label: 'Alquileres', roles: ['admin', 'assistant', 'broker', 'financial'] },
  { to: '/alquileres/vencimientos', label: 'Vencimientos', roles: ['admin', 'assistant', 'broker', 'financial'] },
  { to: '/alquileres/liquidaciones', label: 'Liquidaciones', roles: ['admin', 'assistant', 'financial'] },
  { to: '/alquileres/reglas-comision', label: 'Reglas de comisión', roles: ['admin', 'financial'] },
];
