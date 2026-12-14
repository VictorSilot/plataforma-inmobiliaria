import type { RouteObject } from 'react-router-dom';
import type { NavItem } from '@/types';
import { lazyPage } from '@/lib/lazyPage';

// Páginas preguiçosas (§29/§36): o chunk de cada página só é baixado
// ao abrir a rota; os formulários públicos ficam leves (sem pdf-lib
// nem qrcode).
const PublicFormPage = lazyPage(() => import('./pages/PublicFormPage'), 'PublicFormPage');
const CaptacaoPublicPage = lazyPage(
  () => import('./pages/CaptacaoPublicPage'),
  'CaptacaoPublicPage',
);
const PreAnalisePublicPage = lazyPage(
  () => import('./pages/PreAnalisePublicPage'),
  'PreAnalisePublicPage',
);
const PublicFormLinkPage = lazyPage(
  () => import('./pages/PublicFormLinkPage'),
  'PublicFormLinkPage',
);
const FormsListPage = lazyPage(() => import('./pages/FormsListPage'), 'FormsListPage');
const FormBuilderPage = lazyPage(() => import('./pages/FormBuilderPage'), 'FormBuilderPage');
const SubmissionsListPage = lazyPage(
  () => import('./pages/SubmissionsListPage'),
  'SubmissionsListPage',
);
const SubmissionReviewPage = lazyPage(
  () => import('./pages/SubmissionReviewPage'),
  'SubmissionReviewPage',
);

/**
 * Módulo de formulários (§30–§37 + Etapa 16).
 * Rotas descobertas automaticamente por src/routes.tsx.
 *
 * ROTAS PÚBLICAS (sem login) — AÇÃO DO COORDENADOR em src/routes.tsx:
 * adicionar ao Set AUTH_PATHS estas linhas (a de :token já existe):
 *
 *   '/formularios/captacao-imoveis',
 *   '/formularios/pre-analise-financiamento',
 *   '/formularios/link/:token',
 *
 * Sem isso, as páginas públicas ficam montadas mas exigem sessão e o
 * visitante é redirecionado para /login. As páginas já funcionam sem
 * sessão (cliente anônimo, RPCs get_public_form /
 * get_public_form_link / submit_public_form).
 *
 * ROTAS PÚBLICAS:
 *   /formularios/captacao-imoveis          captação, 12 seções (§31)
 *   /formularios/pre-analise-financiamento pré-análise, 6 passos (§33)
 *   /formularios/link/:token               enlace único por cliente
 *   /formularios/:token                    formulário do construtor (Etapa 16)
 * As rotas estáticas vencem a dinâmica /formularios/:token no React
 * Router; nenhum dado sensível vai na URL (§36).
 *
 * ROTAS DE ADMINISTRAÇÃO (com sessão, dentro de AppLayout):
 *   /formularios                 lista por categorias (?categoria=…)
 *   /formularios/nuevo           construtor de personalizados
 *   /formularios/:id             editar formulário
 *   /formularios/envios          respostas recebidas
 *   /formularios/respostas       idem (nome do menu §30)
 *   /formularios/envios/:id      revisão com decisão humana
 *
 * MENU LATERAL (hierarquia §28/§29, para o coordenador registrar):
 *   FORMULÁRIOS
 *     Todos            → /formularios
 *     Captação         → /formularios?categoria=captacao
 *     Pré-análise      → /formularios?categoria=pre-analise
 *     Compra           → /formularios?categoria=compra
 *     Locação          → /formularios?categoria=locacao
 *     Avaliação        → /formularios?categoria=avaliacao
 *     Regularização    → /formularios?categoria=regularizacao
 *     Personalizados   → /formularios?categoria=personalizados
 *     Respostas        → /formularios/respostas
 *     Arquivados       → /formularios?categoria=arquivados
 */
export const featureRoutes: RouteObject[] = [
  { path: '/formularios/captacao-imoveis', element: <CaptacaoPublicPage /> },
  { path: '/formularios/pre-analise-financiamento', element: <PreAnalisePublicPage /> },
  { path: '/formularios/link/:token', element: <PublicFormLinkPage /> },
  { path: '/formularios/:token', element: <PublicFormPage /> },
  { path: '/formularios', element: <FormsListPage /> },
  { path: '/formularios/nuevo', element: <FormBuilderPage /> },
  { path: '/formularios/envios', element: <SubmissionsListPage /> },
  { path: '/formularios/respostas', element: <SubmissionsListPage /> },
  { path: '/formularios/envios/:id', element: <SubmissionReviewPage /> },
  { path: '/formularios/:id', element: <FormBuilderPage /> },
];

/** Somente as rotas de administração aparecem no menu lateral. */
export const navItems: NavItem[] = [
  { to: '/formularios', label: 'Todos os formulários' },
  { to: '/formularios?categoria=captacao', label: 'Captação de imóveis' },
  { to: '/formularios?categoria=pre-analise', label: 'Pré-análise de financiamento' },
  { to: '/formularios?categoria=compra', label: 'Interessados em compra' },
  { to: '/formularios?categoria=locacao', label: 'Interessados em locação' },
  { to: '/formularios?categoria=avaliacao', label: 'Solicitações de avaliação' },
  { to: '/formularios?categoria=regularizacao', label: 'Solicitações de regularização' },
  { to: '/formularios?categoria=personalizados', label: 'Formulários personalizados' },
  { to: '/formularios/respostas', label: 'Respostas recebidas' },
  { to: '/formularios?categoria=arquivados', label: 'Formulários arquivados' },
];
