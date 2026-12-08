import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { PropertyListPage } from './pages/PropertyListPage';
import { PropertyDetailPage } from './pages/PropertyDetailPage';
import { PropertyFormPage } from './pages/PropertyFormPage';
import { CapturesPage } from './pages/CapturesPage';

/**
 * Módulo de inmuebles y captaciones (Etapa 4).
 * Rutas descubiertas automáticamente por src/routes.tsx: no se edita
 * routes.tsx para enchufar este módulo.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/inmuebles', element: <PropertyListPage /> },
  { path: '/inmuebles/nuevo', element: <PropertyFormPage /> },
  { path: '/inmuebles/:id', element: <PropertyDetailPage /> },
  { path: '/inmuebles/:id/editar', element: <PropertyFormPage /> },
  { path: '/captaciones', element: <CapturesPage /> },
];

export const navItems: NavItem[] = [
  { to: '/inmuebles', label: 'Inmuebles' },
  { to: '/captaciones', label: 'Captaciones' },
];
