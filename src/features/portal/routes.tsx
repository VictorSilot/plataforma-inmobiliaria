import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const PortalListPage = lazyPage(() => import('./pages/PortalListPage'), 'PortalListPage');
const PortalDetailPage = lazyPage(() => import('./pages/PortalDetailPage'), 'PortalDetailPage');
const PublishControlPage = lazyPage(() => import('./pages/PublishControlPage'), 'PublishControlPage');
const LeadsPage = lazyPage(() => import('./pages/LeadsPage'), 'LeadsPage');

/**
 * Módulo de portal público (Etapa 13).
 * Rotas descobertas automaticamente por src/routes.tsx: não se edita
 * routes.tsx para conectar este módulo.
 *
 * ROTAS PÚBLICAS — AÇÃO PENDENTE DO COORDENADOR (fora do escopo
 * desta etapa: src/routes.tsx não pode ser editado daqui):
 * ------------------------------------------------------------------
 * Hoje, src/routes.tsx só trata como públicas as rotas de AUTH_PATHS
 * (/login, /registro, /recuperar, /restablecer, /auth/callback); o
 * restante fica dentro de RequireAuth + AppLayout. Para que /portal e
 * /portal/:listingId renderizem SEM sessão, é preciso adicioná-las a
 * AUTH_PATHS em src/routes.tsx (ou, melhor, admitir uma marca de rota
 * pública em FeatureModule). Sem essa alteração, o portal público fica
 * montado, mas exige sessão, e a visita sem login é redirecionada para
 * /login. As páginas já foram escritas para funcionar sem sessão
 * (cliente anônimo, sem useCurrentUser nem AppLayout): elas não precisam de
 * nenhuma alteração, apenas a conexão em routes.tsx.
 *
 * ROTAS DE ADMINISTRAÇÃO (com sessão, dentro de AppLayout):
 * /portal-admin (painel de publicação) e /portal-admin/leads.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/portal', element: <PortalListPage /> },
  { path: '/portal/:listingId', element: <PortalDetailPage /> },
  { path: '/portal-admin', element: <PublishControlPage /> },
  { path: '/portal-admin/leads', element: <LeadsPage /> },
];

/** Apenas as rotas de administração aparecem no menu lateral. */
export const navItems: NavItem[] = [
  { to: '/portal-admin', label: 'Portal público' },
  { to: '/portal-admin/leads', label: 'Leads do portal' },
];
