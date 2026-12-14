import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const LandingPage = lazyPage(() => import('./pages/LandingPage'), 'LandingPage');
const PrivacyPage = lazyPage(() => import('./pages/LegalPages'), 'PrivacyPage');
const TermsPage = lazyPage(() => import('./pages/LegalPages'), 'TermsPage');

/**
 * Página inicial pública (Etapa 17).
 * Rotas descobertas automaticamente por src/routes.tsx: não se edita
 * routes.tsx para conectar este módulo.
 *
 * ROTAS PÚBLICAS: `/` (o site da imobiliária), `/privacidade` e
 * `/termos` (páginas legais mínimas) estão em AUTH_PATHS de
 * src/routes.tsx e renderizam SEM sessão. A página não usa AppLayout
 * nem useCurrentUser: apenas o serviço público do portal.
 *
 * O painel de administração fica em /panel (ver src/routes.tsx).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/', element: <LandingPage /> },
  { path: '/privacidade', element: <PrivacyPage /> },
  { path: '/termos', element: <TermsPage /> },
];

/** A página pública não aparece no menu lateral do painel. */
export const navItems: NavItem[] = [];
