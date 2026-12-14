import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const ContractsListPage = lazyPage(() => import('./pages/ContractsListPage'), 'ContractsListPage');
const ContractDetailPage = lazyPage(() => import('./pages/ContractDetailPage'), 'ContractDetailPage');
const ContractWizardPage = lazyPage(() => import('./pages/ContractWizardPage'), 'ContractWizardPage');
const TemplatesListPage = lazyPage(() => import('./pages/TemplatesListPage'), 'TemplatesListPage');
const TemplateFormPage = lazyPage(() => import('./pages/TemplateFormPage'), 'TemplateFormPage');

/**
 * Módulo de contratos e documentos automáticos (Etapa 6).
 * Todas as rotas ficam dentro do layout protegido (RequireAuth + menu).
 * As rotas estáticas (/contratos/nuevo, /plantillas/nueva) são resolvidas
 * pelo React Router antes das dinâmicas /contratos/:id e /plantillas/:id.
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
  { to: '/plantillas', label: 'Modelos' },
];
