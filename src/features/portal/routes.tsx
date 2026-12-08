import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { PortalListPage } from './pages/PortalListPage';
import { PortalDetailPage } from './pages/PortalDetailPage';
import { PublishControlPage } from './pages/PublishControlPage';
import { LeadsPage } from './pages/LeadsPage';

/**
 * Módulo de portal público (Etapa 13).
 * Rutas descubiertas automáticamente por src/routes.tsx: no se edita
 * routes.tsx para enchufar este módulo.
 *
 * RUTAS PÚBLICAS — ACCIÓN PENDIENTE DEL COORDINADOR (fuera del alcance
 * de esta etapa: src/routes.tsx no se puede editar desde aquí):
 * ------------------------------------------------------------------
 * src/routes.tsx hoy solo trata como públicas las rutas de AUTH_PATHS
 * (/login, /registro, /recuperar, /restablecer, /auth/callback); el
 * resto va dentro de RequireAuth + AppLayout. Para que /portal y
 * /portal/:listingId rendericen SIN sesión, hay que añadirlas a
 * AUTH_PATHS en src/routes.tsx (o, mejor, admitir una marca de ruta
 * pública en FeatureModule). Sin ese cambio, el portal público queda
 * montado pero exige sesión, y la visita sin login se redirige a
 * /login. Las páginas ya están escritas para funcionar sin sesión
 * (cliente anónimo, sin useCurrentUser ni AppLayout): no necesitan
 * ningún cambio, solo el enchufe en routes.tsx.
 *
 * RUTAS DE ADMINISTRACIÓN (con sesión, dentro de AppLayout):
 * /portal-admin (panel de publicación) y /portal-admin/leads.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/portal', element: <PortalListPage /> },
  { path: '/portal/:listingId', element: <PortalDetailPage /> },
  { path: '/portal-admin', element: <PublishControlPage /> },
  { path: '/portal-admin/leads', element: <LeadsPage /> },
];

/** Solo las rutas de administración aparecen en el menú lateral. */
export const navItems: NavItem[] = [
  { to: '/portal-admin', label: 'Portal público' },
  { to: '/portal-admin/leads', label: 'Leads del portal' },
];
