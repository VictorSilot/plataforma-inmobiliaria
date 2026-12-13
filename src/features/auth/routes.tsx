import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';

/**
 * Módulo de autenticação (Etapa 2).
 * As rotas são públicas (não ficam dentro do layout com menu lateral).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/registro', element: <RegisterPage /> },
  { path: '/recuperar', element: <ForgotPasswordPage /> },
  { path: '/restablecer', element: <ResetPasswordPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
];

/** A autenticação não adiciona itens ao menu lateral. */
export const navItems: NavItem[] = [];
