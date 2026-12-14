import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const PropertyListPage = lazyPage(() => import('./pages/PropertyListPage'), 'PropertyListPage');
const PropertyDetailPage = lazyPage(() => import('./pages/PropertyDetailPage'), 'PropertyDetailPage');
const PropertyFormPage = lazyPage(() => import('./pages/PropertyFormPage'), 'PropertyFormPage');
const CapturesPage = lazyPage(() => import('./pages/CapturesPage'), 'CapturesPage');

/**
 * Módulo de imóveis e captações (Etapa 4).
 * Rotas descobertas automaticamente por src/routes.tsx: não se edita
 * routes.tsx para conectar este módulo.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/inmuebles', element: <PropertyListPage /> },
  { path: '/inmuebles/nuevo', element: <PropertyFormPage /> },
  { path: '/inmuebles/:id', element: <PropertyDetailPage /> },
  { path: '/inmuebles/:id/editar', element: <PropertyFormPage /> },
  { path: '/captaciones', element: <CapturesPage /> },
];

export const navItems: NavItem[] = [
  { to: '/inmuebles', label: 'Imóveis' },
  { to: '/captaciones', label: 'Captações' },
];
