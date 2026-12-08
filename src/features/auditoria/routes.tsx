import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { AuditPage } from './pages/AuditPage';
import { BackupsPage } from './pages/BackupsPage';
import { LgpdPage } from './pages/LgpdPage';

/**
 * Módulo de auditoría, respaldos y LGPD (Etapa 15).
 *
 * El visor de auditoría y el panel de respaldos son solo para
 * administrador y financiero (RequireRole en cada página); la barrera
 * real es RLS en la base de datos.
 *
 * NOTA DE INTEGRACIÓN: estas rutas existen en el módulo pero todavía
 * no están registradas en src/routes.tsx (fuera del alcance de la
 * Etapa 15). El coordinador debe añadir `featureRoutes` y `navItems`
 * de este módulo a src/routes.tsx, como se hizo con los módulos de
 * las etapas anteriores.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/auditoria', element: <AuditPage /> },
  { path: '/auditoria/respaldos', element: <BackupsPage /> },
  { path: '/auditoria/lgpd', element: <LgpdPage /> },
];

export const navItems: NavItem[] = [
  { to: '/auditoria', label: 'Auditoría' },
  { to: '/auditoria/respaldos', label: 'Respaldos' },
  { to: '/auditoria/lgpd', label: 'Herramientas LGPD' },
];
