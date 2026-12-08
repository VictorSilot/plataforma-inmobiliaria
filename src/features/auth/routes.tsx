import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';

/**
 * Módulo de autenticación (Etapa 2).
 * Las rutas son públicas (no van dentro del layout con menú lateral).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/registro', element: <RegisterPage /> },
  { path: '/recuperar', element: <ForgotPasswordPage /> },
  { path: '/restablecer', element: <ResetPasswordPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
];

/** La autenticación no añade elementos al menú lateral. */
export const navItems: NavItem[] = [];
