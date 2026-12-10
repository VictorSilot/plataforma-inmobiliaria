import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { supabase } from '@/lib/supabase';
import { resendConfirmationEmail } from '../services/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

/**
 * Página de retorno de los enlaces de correo de Supabase Auth
 * (confirmación de registro e invitación por enlace).
 *
 * Por qué esta página hace el trabajo explícito en lugar de solo
 * esperar la sesión:
 *
 * - Supabase puede enviar el enlace con un código PKCE (`?code=...`)
 *   en vez de con un token en el fragmento (`#access_token=...`).
 *   El código solo sirve si se canjea con
 *   `exchangeCodeForSession`; sin ese canje la página se quedaba
 *   esperando para siempre en "Confirmando tu acceso…".
 * - Si el enlace caducó, ya se usó o Supabase lo rechazó, la URL trae
 *   `?error=...&error_description=...`. Antes eso también dejaba la
 *   página colgada sin explicar nada.
 * - El canje PKCE necesita el `code_verifier` guardado en el navegador
 *   donde se hizo el registro. Si el enlace se abre en otro navegador,
 *   otro dispositivo o desde la app de correo, el canje falla aunque el
 *   enlace sea válido: hay que abrirlo en el mismo lugar del registro
 *   o pedir un enlace nuevo (formulario de reenvío de esta página).
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading } = useCurrentUser();
  const [error, setError] = useState<string | null>(null);
  const [resendEmail, setResendEmail] = useState('');
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [resendError, setResendError] = useState<string | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const urlError = searchParams.get('error');
    if (urlError) {
      setError(describeUrlError(searchParams.get('error_description'), searchParams.get('error_code')));
      return;
    }

    const code = searchParams.get('code');
    if (code) {
      if (!supabase) {
        setError('Supabase no está configurado en esta aplicación.');
        return;
      }
      void supabase.auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
        if (exchangeError) setError(describeExchangeError(exchangeError.message));
        // Sin error, onAuthStateChange publica la sesión y el efecto de
        // abajo redirige al panel.
      });
      return;
    }

    // Flujo implícito (#access_token=...): supabase-js lo detecta solo
    // al iniciar el cliente. Si no hay sesión tras unos segundos, el
    // temporizador de abajo muestra la ayuda en vez de esperar siempre.
  }, [searchParams]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      // Al panel de administración (Etapa 17: '/' es la web pública).
      navigate('/panel', { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate]);

  // Si nada completó la confirmación en 20 s, no dejar la pantalla
  // colgada: explicar qué pudo pasar y cómo reintentarlo.
  useEffect(() => {
    if (error || isAuthenticated) return;
    const timer = window.setTimeout(() => {
      setError(
        'El enlace no completó la confirmación. Puede haber caducado, ya haberse usado, o haberse abierto en otro navegador distinto al del registro. Pide un enlace nuevo abajo o inicia sesión: si tu cuenta ya quedó confirmada, entrarás directamente.',
      );
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [error, isAuthenticated]);

  async function onResend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendError(null);
    setResendState('sending');
    try {
      await resendConfirmationEmail(resendEmail.trim());
      setResendState('sent');
    } catch (err) {
      setResendError(errorMessage(err));
      setResendState('failed');
    }
  }

  return (
    <AuthLayout title="Confirmando tu acceso…" subtitle="Espera un momento.">
      {error ? (
        <div className="space-y-4">
          <Alert variant="error" title="No se pudo confirmar el enlace">
            {error}
          </Alert>
          <p className="text-sm text-slate-600">
            Abre el enlace de confirmación en el mismo navegador y dispositivo donde te
            registraste. Si ya lo intentaste ahí, pide un enlace nuevo con tu correo:
          </p>
          <form onSubmit={onResend} className="space-y-4" noValidate>
            <Field label="Correo electrónico" error={resendError ?? undefined}>
              <Input
                type="email"
                autoComplete="email"
                placeholder="tu@correo.com"
                value={resendEmail}
                onChange={(event) => setResendEmail(event.target.value)}
              />
            </Field>
            <Button type="submit" loading={resendState === 'sending'} className="w-full">
              Enviar un enlace nuevo
            </Button>
          </form>
          {resendState === 'sent' && (
            <Alert variant="success" title="Correo enviado">
              Te enviamos un enlace nuevo. Ábrelo en este mismo navegador.
            </Alert>
          )}
          <p className="text-center text-sm text-slate-600">
            ¿Ya confirmaste antes?{' '}
            <Link to="/login" className="font-medium text-emerald-700 hover:underline">
              Iniciar sesión
            </Link>
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {isLoading
            ? 'Comprobando el enlace de acceso…'
            : 'Si esta pantalla no avanza, el enlace caducó o ya se usó. Solicita uno nuevo desde la pantalla de inicio de sesión.'}
        </p>
      )}
    </AuthLayout>
  );
}

function describeUrlError(description: string | null, code: string | null): string {
  if (description) {
    const text = description.replaceAll('+', ' ');
    if (/expired/i.test(text)) {
      return 'El enlace caducó. Pide un enlace nuevo abajo con tu correo.';
    }
    return text;
  }
  if (code) return `Supabase rechazó el enlace (código ${code}). Pide un enlace nuevo abajo.`;
  return 'Supabase rechazó el enlace. Pide un enlace nuevo abajo.';
}

function describeExchangeError(message: string): string {
  if (/code verifier|verifier/i.test(message)) {
    return 'El enlace se abrió en otro navegador o dispositivo distinto al del registro, y por eso no se pudo completar. Ábrelo en el mismo navegador y dispositivo donde te registraste, o pide un enlace nuevo abajo y ábrelo ahí.';
  }
  if (/expired|expir/i.test(message)) {
    return 'El enlace caducó. Pide un enlace nuevo abajo con tu correo.';
  }
  if (/invalid|already used|used/i.test(message)) {
    return 'El enlace ya se usó o no es válido. Pide un enlace nuevo abajo, o inicia sesión si tu cuenta ya quedó confirmada.';
  }
  return message;
}
