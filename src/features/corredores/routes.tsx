import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const BrokersPage = lazyPage(() => import('./pages/BrokersPage'), 'BrokersPage');
const BrokerDetailPage = lazyPage(() => import('./pages/BrokerDetailPage'), 'BrokerDetailPage');

/**
 * Módulo de corretores (Etapa 5).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/corredores', element: <BrokersPage /> },
  { path: '/corredores/:id', element: <BrokerDetailPage /> },
];

export const navItems: NavItem[] = [
  { to: '/corredores', label: 'Corretores', roles: ['admin', 'assistant', 'broker'] },
];
