import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { ContractsListPage } from './pages/ContractsListPage';
import { ContractDetailPage } from './pages/ContractDetailPage';
import { ContractWizardPage } from './pages/ContractWizardPage';
import { TemplatesListPage } from './pages/TemplatesListPage';
import { TemplateFormPage } from './pages/TemplateFormPage';

/**
 * Módulo de contratos y documentos automáticos (Etapa 6).
 * Todas las rutas van dentro del layout protegido (RequireAuth + menú).
 * Las rutas estáticas (/contratos/nuevo, /plantillas/nueva) las resuelve
 * React Router antes que las dinámicas /contratos/:id y /plantillas/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/contratos', element: <ContractsListPage /> },
  { path: '/contratos/nuevo', element: <ContractWizardPage /> },
  { path: '/contratos/:id', element: <ContractDetailPage /> },
  { path: '/plantillas', element: <TemplatesListPage /> },
  { path: '/plantillas/nueva', element: <TemplateFormPage /> },
  { path: '/plantillas/:id/editar', element: <TemplateFormPage /> },
];

export const navItems: NavItem[] = [
  { to: '/contratos', label: 'Contratos' },
  { to: '/plantillas', label: 'Plantillas' },
];
