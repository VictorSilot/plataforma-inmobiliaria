import type { RouteObject } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { RequireAuth } from '@/components/guards';
import type { FeatureModule, NavItem } from '@/types';
import { HomePage } from '@/features/home/HomePage';

/**
 * Descubrimiento automático de módulos.
 *
 * Cada módulo de src/features/<modulo>/routes.tsx exporta `featureRoutes`
 * (RouteObject[]) y `navItems` (NavItem[]). Añadir un módulo nuevo en
 * una etapa posterior es solo crear su carpeta con su routes.tsx: este
 * archivo NO se edita para enchufarlo.
 *
 * Las rutas de autenticación (/login, /registro, ...) y del portal
 * público (/portal, /portal/:listingId) son públicas y viven fuera del
 * layout; el resto va dentro de RequireAuth + AppLayout.
 *
 * La página principal pública (/) vive en el módulo `landing`
 * (Etapa 17): es la web de la inmobiliaria, sin sesión. El inicio del
 * panel de administración se mudó de `/` a `/panel` para dejar la raíz
 * libre para la página pública.
 */
const featureModules = import.meta.glob<FeatureModule>('./features/*/routes.tsx', {
  eager: true,
});

const AUTH_PATHS = new Set([
  '/',
  '/privacidade',
  '/termos',
  '/login',
  '/registro',
  '/recuperar',
  '/restablecer',
  '/auth/callback',
  '/portal',
  '/portal/:listingId',
  '/formularios/:token',
]);

const publicRoutes: RouteObject[] = [];
const protectedRoutes: RouteObject[] = [];
const allNavItems: NavItem[] = [{ to: '/panel', label: 'Inicio', end: true }];

for (const module of Object.values(featureModules)) {
  for (const route of module.featureRoutes) {
    if (route.path && AUTH_PATHS.has(route.path)) {
      publicRoutes.push(route);
    } else {
      protectedRoutes.push(route);
    }
  }
  allNavItems.push(...module.navItems);
}

export const navItems: NavItem[] = allNavItems;

export const appRoutes: RouteObject[] = [
  ...publicRoutes,
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [{ path: '/panel', element: <HomePage /> }, ...protectedRoutes],
  },
  { path: '*', element: <NotFoundPage /> },
];

function NotFoundPage() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-center">
      <h1 className="text-2xl font-bold text-slate-900">Página no encontrada</h1>
      <p className="text-slate-600">La dirección no existe o ya no está disponible.</p>
      <a href="/" className="text-emerald-700 hover:underline">
        Volver al inicio
      </a>
    </div>
  );
}
