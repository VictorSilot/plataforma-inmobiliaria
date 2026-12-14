import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const AssistantPage = lazyPage(() => import('./pages/AssistantPage'), 'AssistantPage');

/**
 * Módulo de IA (Etapa 14).
 *
 * O assistente local funciona hoje (motor determinístico com dados reais
 * da empresa). O modo LLM está pronto, mas desativado: sem
 * provedor escolhido nem credenciais, a interface indica isso e nunca
 * finge uma resposta de modelo.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/ia/asistente', element: <AssistantPage /> },
];

export const navItems: NavItem[] = [{ to: '/ia/asistente', label: 'Assistente IA' }];
