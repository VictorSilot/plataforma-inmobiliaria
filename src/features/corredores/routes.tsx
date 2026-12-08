import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { BrokersPage } from './pages/BrokersPage';
import { BrokerDetailPage } from './pages/BrokerDetailPage';

/**
 * Módulo de corredores (Etapa 5).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/corredores', element: <BrokersPage /> },
  { path: '/corredores/:id', element: <BrokerDetailPage /> },
];

export const navItems: NavItem[] = [
  { to: '/corredores', label: 'Corredores', roles: ['admin', 'assistant', 'broker'] },
];
