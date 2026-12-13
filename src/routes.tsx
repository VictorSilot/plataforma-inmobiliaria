import type { RouteObject } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { RequireAuth } from '@/components/guards';
import type { FeatureModule, NavItem } from '@/types';
import { HomePage } from '@/features/home/HomePage';

/**
 * Descoberta automática de módulos.
 *
 * Cada módulo de src/features/<modulo>/routes.tsx exporta `featureRoutes`
 * (RouteObject[]) e `navItems` (NavItem[]). Adicionar um módulo novo em
 * uma etapa posterior é só criar sua pasta com seu routes.tsx: este
 * arquivo NÃO é editado para conectá-lo.
 *
 * As rotas de autenticação (/login, /registro, ...) e do portal
 * público (/portal, /portal/:listingId) são públicas e vivem fora do
 * layout; o resto vai dentro de RequireAuth + AppLayout.
 *
 * A página principal pública (/) vive no módulo `landing`
 * (Etapa 17): é o site da imobiliária, sem sessão. O início do
 * painel de administração mudou de `/` para `/panel` para deixar a raiz
 * livre para a página pública.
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
const allNavItems: NavItem[] = [{ to: '/panel', label: 'Início', end: true }];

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
      <h1 className="text-2xl font-bold text-slate-900">Página não encontrada</h1>
      <p className="text-slate-600">O endereço não existe ou não está mais disponível.</p>
      <a href="/" className="text-emerald-700 hover:underline">
        Voltar ao início
      </a>
    </div>
  );
}
