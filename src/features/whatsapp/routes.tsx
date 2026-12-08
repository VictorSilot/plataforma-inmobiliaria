import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { InboxPage } from './pages/InboxPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { RemindersPage } from './pages/RemindersPage';

/**
 * Módulo de WhatsApp (Etapa 14).
 *
 * MODO SIMULACIÓN: sin cuenta de WhatsApp Business verificada ni
 * credenciales de Meta, ningún mensaje sale de la plataforma. Los
 * mensajes salientes se guardan con estado SIMULADO y la bandeja lo
 * muestra siempre. El webhook entrante está documentado como stub
 * (services/webhook.ts) y su despliegue real es trabajo de la Etapa 15.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/whatsapp', element: <InboxPage /> },
  { path: '/whatsapp/plantillas', element: <TemplatesPage /> },
  { path: '/whatsapp/recordatorios', element: <RemindersPage /> },
];

export const navItems: NavItem[] = [
  { to: '/whatsapp', label: 'WhatsApp' },
  { to: '/whatsapp/plantillas', label: 'Plantillas WhatsApp' },
  { to: '/whatsapp/recordatorios', label: 'Recordatorios' },
];
