import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const OperacoesPage = lazyPage(() => import('./pages/OperacoesPage'), 'OperacoesPage');
const AssociadasPage = lazyPage(() => import('./pages/AssociadasPage'), 'AssociadasPage');
const RegularizacaoPage = lazyPage(() => import('./pages/RegularizacaoPage'), 'RegularizacaoPage');
const DimobPage = lazyPage(() => import('./pages/DimobPage'), 'DimobPage');
const FunilPage = lazyPage(() => import('./pages/FunilPage'), 'FunilPage');

/**
 * Módulo de operações (migração 018): vendas/comissões, empresas
 * associadas, regularização, DIMOB e funil/rodízio.
 * Todos os caminhos vão dentro do layout protegido (RequireAuth + menu).
 */
export const featureRoutes: RouteObject[] = [
  { path: '/operacoes', element: <OperacoesPage /> },
  { path: '/associadas', element: <AssociadasPage /> },
  { path: '/regularizacao', element: <RegularizacaoPage /> },
  { path: '/dimob', element: <DimobPage /> },
  { path: '/funil', element: <FunilPage /> },
];

export const navItems: NavItem[] = [
  { to: '/operacoes', label: 'Operações' },
  { to: '/funil', label: 'Funil' },
  { to: '/associadas', label: 'Associadas' },
  { to: '/regularizacao', label: 'Regularização' },
  { to: '/dimob', label: 'DIMOB' },
];
