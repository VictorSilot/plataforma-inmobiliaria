import type { RouteObject } from 'react-router-dom';
import type { RoleKey } from '@/lib/roles';

/** Lo que exporta cada modulo de src/features para enchufarse al router. */
export interface FeatureModule {
  featureRoutes: RouteObject[];
  navItems: NavItem[];
}

export interface NavItem {
  to: string;
  label: string;
  /** Si se indica, el item solo se muestra a usuarios con alguno de estos roles. */
  roles?: RoleKey[];
  /** Si es true, el enlace solo se marca activo con coincidencia exacta. */
  end?: boolean;
}
