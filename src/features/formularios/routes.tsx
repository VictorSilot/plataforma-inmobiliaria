import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { PublicFormPage } from './pages/PublicFormPage';
import { FormsListPage } from './pages/FormsListPage';
import { FormBuilderPage } from './pages/FormBuilderPage';
import { SubmissionsListPage } from './pages/SubmissionsListPage';
import { SubmissionReviewPage } from './pages/SubmissionReviewPage';

/**
 * Módulo de formularios públicos (Etapa 16).
 * Rutas descubiertas automáticamente por src/routes.tsx: no se edita
 * routes.tsx para enchufar este módulo.
 *
 * RUTA PÚBLICA — ACCIÓN PENDIENTE DEL COORDINADOR (fuera del alcance
 * de esta etapa: src/routes.tsx no se puede editar desde aquí):
 * ------------------------------------------------------------------
 * src/routes.tsx hoy solo trata como públicas las rutas de AUTH_PATHS
 * (/login, /registro, /recuperar, /restablecer, /auth/callback,
 * /portal, /portal/:listingId); el resto va dentro de RequireAuth +
 * AppLayout. Para que /formularios/:token renderice SIN sesión, hay
 * que añadir esta línea al Set AUTH_PATHS en src/routes.tsx:
 *
 *   '/formularios/:token',
 *
 * (mismo patrón de una línea que el portal en la Etapa 13). Sin ese
 * cambio, la página pública queda montada pero exige sesión, y el
 * visitante sin login se redirige a /login. La página ya está escrita
 * para funcionar sin sesión (cliente anónimo, sin useCurrentUser ni
 * AppLayout): no necesita ningún cambio, solo el enchufe en routes.tsx.
 *
 * ESQUEMA DE LA URL PÚBLICA: /formularios/<secure_token>, donde
 * <secure_token> es public_forms.secure_token (UUID aleatorio
 * generado en la aplicación; nunca el id de la fila). Ver
 * db/migrations/016_formularios_publicos.sql.
 *
 * RUTAS DE ADMINISTRACIÓN (con sesión, dentro de AppLayout):
 * /formularios (lista), /formularios/nuevo (constructor),
 * /formularios/:id (editar), /formularios/envios (envíos recibidos),
 * /formularios/envios/:id (revisión con decisión humana).
 * Las rutas estáticas (/formularios/nuevo, /formularios/envios) las
 * resuelve React Router antes que la dinámica /formularios/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/formularios/:token', element: <PublicFormPage /> },
  { path: '/formularios', element: <FormsListPage /> },
  { path: '/formularios/nuevo', element: <FormBuilderPage /> },
  { path: '/formularios/envios', element: <SubmissionsListPage /> },
  { path: '/formularios/envios/:id', element: <SubmissionReviewPage /> },
  { path: '/formularios/:id', element: <FormBuilderPage /> },
];

/** Solo las rutas de administración aparecen en el menú lateral. */
export const navItems: NavItem[] = [
  { to: '/formularios', label: 'Formularios' },
  { to: '/formularios/envios', label: 'Envíos recibidos' },
];
