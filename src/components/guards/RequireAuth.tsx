import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/**
 * Exige sesion. Sin sesion redirige a /login (guardando la ruta a la que
 * se queria entrar). Si el usuario inicio sesion pero no tiene perfil
 * todavia, lo envia al alta de empresa (/empresas/nueva), salvo que ya
 * este alli.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { isAuthenticated, isLoading, needsOnboarding } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (needsOnboarding && location.pathname !== '/empresas/nueva') {
    return <Navigate to="/empresas/nueva" replace />;
  }

  return <>{children}</>;
}
