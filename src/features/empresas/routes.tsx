import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { CompanyOnboardingPage } from './pages/CompanyOnboardingPage';
import { CompanyPage } from './pages/CompanyPage';
import { UsersPage } from './pages/UsersPage';
import { ProfilePage } from './pages/ProfilePage';

/**
 * Módulo de empresas, usuarios y roles (Etapa 2).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/empresas/nueva', element: <CompanyOnboardingPage /> },
  { path: '/empresas', element: <CompanyPage /> },
  { path: '/empresas/usuarios', element: <UsersPage /> },
  { path: '/perfil', element: <ProfilePage /> },
];

export const navItems: NavItem[] = [
  { to: '/empresas', label: 'Mi empresa', roles: ['admin'] },
  { to: '/empresas/usuarios', label: 'Usuarios y roles', roles: ['admin'] },
  { to: '/perfil', label: 'Mi perfil' },
];
