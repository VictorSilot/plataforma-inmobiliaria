import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { OperacoesPage } from './pages/OperacoesPage';
import { AssociadasPage } from './pages/AssociadasPage';
import { RegularizacaoPage } from './pages/RegularizacaoPage';
import { DimobPage } from './pages/DimobPage';
import { FunilPage } from './pages/FunilPage';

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
