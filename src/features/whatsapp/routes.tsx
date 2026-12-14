import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

const InboxPage = lazyPage(() => import('./pages/InboxPage'), 'InboxPage');
const TemplatesPage = lazyPage(() => import('./pages/TemplatesPage'), 'TemplatesPage');
const RemindersPage = lazyPage(() => import('./pages/RemindersPage'), 'RemindersPage');

/**
 * Módulo de WhatsApp (Etapa 14).
 *
 * MODO SIMULAÇÃO: sem conta do WhatsApp Business verificada nem
 * credenciais da Meta, nenhuma mensagem sai da plataforma. As
 * mensagens de saída são salvas com estado SIMULADO e a caixa de entrada
 * mostra isso sempre. O webhook de entrada está documentado como stub
 * (services/webhook.ts) e sua implantação real é trabalho da Etapa 15.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/whatsapp', element: <InboxPage /> },
  { path: '/whatsapp/plantillas', element: <TemplatesPage /> },
  { path: '/whatsapp/recordatorios', element: <RemindersPage /> },
];

export const navItems: NavItem[] = [
  { to: '/whatsapp', label: 'WhatsApp' },
  { to: '/whatsapp/plantillas', label: 'Modelos WhatsApp' },
  { to: '/whatsapp/recordatorios', label: 'Lembretes' },
];
