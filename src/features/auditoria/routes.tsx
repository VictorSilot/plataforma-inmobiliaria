import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const AuditPage = lazyPage(() => import('./pages/AuditPage'), 'AuditPage');
const BackupsPage = lazyPage(() => import('./pages/BackupsPage'), 'BackupsPage');
const LgpdPage = lazyPage(() => import('./pages/LgpdPage'), 'LgpdPage');

/**
 * Módulo de auditoria, backups e LGPD (Etapa 15).
 *
 * O visualizador de auditoria e o painel de backups são apenas para
 * administrador e financeiro (RequireRole em cada página); a barreira
 * real é RLS no banco de dados.
 *
 * NOTA DE INTEGRAÇÃO: estes caminhos existem no módulo mas ainda
 * não estão registrados em src/routes.tsx (fora do alcance da
 * Etapa 15). O coordenador deve adicionar `featureRoutes` e `navItems`
 * deste módulo a src/routes.tsx, como se fez com os módulos de
 * as etapas anteriores.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/auditoria', element: <AuditPage /> },
  { path: '/auditoria/respaldos', element: <BackupsPage /> },
  { path: '/auditoria/lgpd', element: <LgpdPage /> },
];

export const navItems: NavItem[] = [
  { to: '/auditoria', label: 'Auditoria' },
  { to: '/auditoria/respaldos', label: 'Backups' },
  { to: '/auditoria/lgpd', label: 'Ferramentas LGPD' },
];
