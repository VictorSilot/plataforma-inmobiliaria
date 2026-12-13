import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { CompanyOnboardingPage } from './pages/CompanyOnboardingPage';
import { CompanyPage } from './pages/CompanyPage';
import { UsersPage } from './pages/UsersPage';
import { ProfilePage } from './pages/ProfilePage';

/**
 * Módulo de empresas, usuários e perfis (Etapa 2).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/empresas/nueva', element: <CompanyOnboardingPage /> },
  { path: '/empresas', element: <CompanyPage /> },
  { path: '/empresas/usuarios', element: <UsersPage /> },
  { path: '/perfil', element: <ProfilePage /> },
];

export const navItems: NavItem[] = [
  { to: '/empresas', label: 'Minha empresa', roles: ['admin'] },
  { to: '/empresas/usuarios', label: 'Usuários e perfis', roles: ['admin'] },
  { to: '/perfil', label: 'Meu perfil' },
];
