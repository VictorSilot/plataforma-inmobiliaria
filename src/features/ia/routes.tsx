import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { AssistantPage } from './pages/AssistantPage';

/**
 * Módulo de IA (Etapa 14).
 *
 * El asistente local funciona hoy (motor determinista con datos reales
 * de la empresa). El modo LLM está listo pero desactivado: sin
 * proveedor elegido ni credenciales, la interfaz lo indica y nunca
 * finge una respuesta de modelo.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/ia/asistente', element: <AssistantPage /> },
];

export const navItems: NavItem[] = [{ to: '/ia/asistente', label: 'Asistente IA' }];
