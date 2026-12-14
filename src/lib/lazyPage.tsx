import { Suspense, lazy, type ComponentType } from 'react';

/**
 * Carregamento preguiçoso de páginas por rota (Complemento §29).
 *
 * Padrão para TODOS os módulos (inclusive rotas públicas novas, ex.:
 * /formularios/captacao-imoveis): no routes.tsx do módulo, em vez de
 * importar a página de forma estática, declare
 *
 *   const MinhaPage = lazyPage(() => import('./pages/MinhaPage'), 'MinhaPage');
 *
 * e use <MinhaPage /> normalmente em featureRoutes. O chunk da página
 * (e das dependências pesadas que só ela usa, ex.: pdf-lib) só é
 * baixado quando a rota é aberta; navItems continua síncrono, então a
 * descoberta de módulos da sidebar (src/routes.tsx) não muda.
 */

/** Fallback leve enquanto o chunk da rota carrega. */
export function PageLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <p className="text-sm text-slate-500">Carregando…</p>
    </div>
  );
}

export function lazyPage<K extends string>(
  loader: () => Promise<Record<K, ComponentType>>,
  name: K,
): ComponentType {
  const Lazy = lazy(async () => ({ default: (await loader())[name] as ComponentType }));
  function LazyPage() {
    return (
      <Suspense fallback={<PageLoading />}>
        <Lazy />
      </Suspense>
    );
  }
  LazyPage.displayName = `Lazy(${name})`;
  return LazyPage;
}
