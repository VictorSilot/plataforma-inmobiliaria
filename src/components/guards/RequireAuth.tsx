import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/**
 * Exige sessão. Sem sessão, redireciona para /login (guardando a rota que
 * se queria acessar). Se o usuário entrou mas ainda não tem perfil,
 * envia para o cadastro da empresa (/empresas/nueva), salvo se já
 * estiver lá.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { isAuthenticated, isLoading, needsOnboarding } = useCurrentUser();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Carregando…</p>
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
