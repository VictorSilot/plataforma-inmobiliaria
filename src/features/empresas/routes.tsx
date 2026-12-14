import { Navigate, type RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const InviteOnlyPage = lazyPage(() => import('./pages/InviteOnlyPage'), 'InviteOnlyPage');
const CompanyPage = lazyPage(() => import('./pages/CompanyPage'), 'CompanyPage');
const UsersPage = lazyPage(() => import('./pages/UsersPage'), 'UsersPage');
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'), 'ProfilePage');

/**
 * Módulo da empresa, usuários e perfis (Etapa 2; Complemento §28).
 *
 * UMA SÓ IMOBILIÁRIA (Mariel López – Corretora de Imóveis): não há
 * criação de novas empresas nem registro empresarial. Quem entra sem
 * perfil vai para /convite e só acessa com o código de convite único
 * do administrador (migração 017). A antiga rota de cadastro de
 * empresa (/empresas/nueva) só redireciona para /convite, para links
 * antigos não quebrarem — ela não cria nada.
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/convite', element: <InviteOnlyPage /> },
  { path: '/empresas/nueva', element: <Navigate to="/convite" replace /> },
  { path: '/empresas', element: <CompanyPage /> },
  { path: '/empresas/usuarios', element: <UsersPage /> },
  { path: '/perfil', element: <ProfilePage /> },
];

export const navItems: NavItem[] = [
  { to: '/empresas', label: 'Minha empresa', roles: ['admin'] },
  { to: '/empresas/usuarios', label: 'Usuários e perfis', roles: ['admin'] },
  { to: '/perfil', label: 'Meu perfil' },
];
