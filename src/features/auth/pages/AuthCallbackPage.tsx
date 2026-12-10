import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/**
 * Página de retorno de los enlaces de correo de Supabase Auth
 * (confirmación de registro e invitación por enlace). supabase-js
 * detecta la sesión en la URL automáticamente; aquí solo se espera a
 * que la sesión exista y se redirige: RequireAuth enviará al usuario al
 * alta de empresa si todavía no tiene perfil.
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useCurrentUser();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      // Al panel de administración (Etapa 17: '/' es la web pública).
      navigate('/panel', { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate]);

  return (
    <AuthLayout title="Confirmando tu acceso…" subtitle="Espera un momento.">
      <p className="text-sm text-slate-500">
        {isLoading
          ? 'Comprobando el enlace de acceso…'
          : 'Si esta pantalla no avanza, el enlace caducó o ya se usó. Solicita uno nuevo desde la pantalla de inicio de sesión.'}
      </p>
    </AuthLayout>
  );
}
