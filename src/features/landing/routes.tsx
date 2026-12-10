import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { LandingPage } from './pages/LandingPage';
import { PrivacyPage, TermsPage } from './pages/LegalPages';

/**
 * Página principal pública (Etapa 17).
 * Rutas descubiertas automáticamente por src/routes.tsx: no se edita
 * routes.tsx para enchufar este módulo.
 *
 * RUTAS PÚBLICAS: `/` (la web de la inmobiliaria), `/privacidade` y
 * `/termos` (páginas legales mínimas) están en AUTH_PATHS de
 * src/routes.tsx y renderizan SIN sesión. La página no usa AppLayout
 * ni useCurrentUser: solo el servicio público del portal.
 *
 * El panel de administración vive en /panel (ver src/routes.tsx).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  { path: '/privacidade', element: <PrivacyPage /> },
  { path: '/termos', element: <TermsPage /> },
];

/** La página pública no aparece en el menú lateral del panel. */
export const navItems: NavItem[] = [];
