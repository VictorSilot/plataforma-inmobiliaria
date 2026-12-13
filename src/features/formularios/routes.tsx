import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { PublicFormPage } from './pages/PublicFormPage';
import { FormsListPage } from './pages/FormsListPage';
import { FormBuilderPage } from './pages/FormBuilderPage';
import { SubmissionsListPage } from './pages/SubmissionsListPage';
import { SubmissionReviewPage } from './pages/SubmissionReviewPage';

/**
 * Módulo de formulários públicos (Etapa 16).
 * Rotas descobertas automaticamente por src/routes.tsx: não se edita
 * routes.tsx para conectar este módulo.
 *
 * ROTA PÚBLICA — AÇÃO PENDENTE DO COORDENADOR (fora do escopo
 * desta etapa: src/routes.tsx não pode ser editado daqui):
 * ------------------------------------------------------------------
 * src/routes.tsx hoje só trata como públicas as rotas de AUTH_PATHS
 * (/login, /registro, /recuperar, /restablecer, /auth/callback,
 * /portal, /portal/:listingId); o resto vai dentro de RequireAuth +
 * AppLayout. Para /formularios/:token renderizar SEM sessão, é preciso
 * adicionar esta linha ao Set AUTH_PATHS em src/routes.tsx:
 *
 *   '/formularios/:token',
 *
 * (mesmo padrão de uma linha do portal na Etapa 13). Sem essa
 * mudança, a página pública fica montada, mas exige sessão, e o
 * visitante sem login é redirecionado para /login. A página já está escrita
 * para funcionar sem sessão (cliente anônimo, sem useCurrentUser nem
 * AppLayout): não precisa de nenhuma mudança, só a conexão em routes.tsx.
 *
 * ESQUEMA DA URL PÚBLICA: /formularios/<secure_token>, onde
 * <secure_token> é public_forms.secure_token (UUID aleatório
 * gerado na aplicação; nunca o id da linha). Ver
 * db/migrations/016_formularios_publicos.sql.
 *
 * ROTAS DE ADMINISTRAÇÃO (com sessão, dentro de AppLayout):
 * /formularios (lista), /formularios/nuevo (construtor),
 * /formularios/:id (editar), /formularios/envios (envios recebidos),
 * /formularios/envios/:id (revisão com decisão humana).
 * As rotas estáticas (/formularios/nuevo, /formularios/envios) são
 * resolvidas pelo React Router antes da dinâmica /formularios/:id.
 */
export const featureRoutes: RouteObject[] = [
  { path: '/formularios/:token', element: <PublicFormPage /> },
  { path: '/formularios', element: <FormsListPage /> },
  { path: '/formularios/nuevo', element: <FormBuilderPage /> },
  { path: '/formularios/envios', element: <SubmissionsListPage /> },
  { path: '/formularios/envios/:id', element: <SubmissionReviewPage /> },
  { path: '/formularios/:id', element: <FormBuilderPage /> },
];

/** Somente as rotas de administração aparecem no menu lateral. */
export const navItems: NavItem[] = [
  { to: '/formularios', label: 'Formulários' },
  { to: '/formularios/envios', label: 'Envios recebidos' },
];
