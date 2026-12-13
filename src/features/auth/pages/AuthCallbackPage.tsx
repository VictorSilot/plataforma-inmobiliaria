import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { supabase } from '@/lib/supabase';
import { resendConfirmationEmail } from '../services/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

/**
 * Página de retorno dos links de e-mail do Supabase Auth
 * (confirmação de cadastro e convite por link).
 *
 * Por que esta página faz o trabalho explícito em vez de apenas
 * aguardar a sessão:
 *
 * - O Supabase pode enviar o link com um código PKCE (`?code=...`)
 *   em vez de um token no fragmento (`#access_token=...`).
 *   O código só serve se for trocado com
 *   `exchangeCodeForSession`; sem essa troca, a página ficava
 *   aguardando para sempre em "Confirmando seu acesso…".
 * - Se o link expirou, já foi usado ou o Supabase o rejeitou, a URL traz
 *   `?error=...&error_description=...`. Antes, isso também deixava a
 *   página travada sem explicar nada.
 * - A troca PKCE precisa do `code_verifier` salvo no navegador
 *   onde o cadastro foi feito. Se o link for aberto em outro navegador,
 *   outro dispositivo ou pelo app de e-mail, a troca falha mesmo que o
 *   link seja válido: é preciso abri-lo no mesmo lugar do cadastro
 *   ou pedir um novo link (formulário de reenvio desta página).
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
        setError('O Supabase não está configurado nesta aplicação.');
        return;
      }
      void supabase.auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
        if (exchangeError) setError(describeExchangeError(exchangeError.message));
        // Sem erro, o onAuthStateChange publica a sessão e o efeito
        // abaixo redireciona para o painel.
      });
      return;
    }

    // Fluxo implícito (#access_token=...): o supabase-js o detecta sozinho
    // ao iniciar o cliente. Se não houver sessão após alguns segundos, o
    // temporizador abaixo mostra a ajuda em vez de aguardar para sempre.
  }, [searchParams]);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      // Para o painel de administração (Etapa 17: '/' é o site público).
      navigate('/panel', { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate]);

  // Se nada concluir a confirmação em 20 s, não deixar a tela
  // travada: explicar o que pode ter acontecido e como tentar de novo.
  useEffect(() => {
    if (error || isAuthenticated) return;
    const timer = window.setTimeout(() => {
      setError(
        'O link não concluiu a confirmação. Ele pode ter expirado, já ter sido usado ou ter sido aberto em outro navegador, diferente do cadastro. Peça um novo link abaixo ou entre: se sua conta já estiver confirmada, você entrará diretamente.',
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
    <AuthLayout title="Confirmando seu acesso…" subtitle="Aguarde um momento.">
      {error ? (
        <div className="space-y-4">
          <Alert variant="error" title="Não foi possível confirmar o link">
            {error}
          </Alert>
          <p className="text-sm text-slate-600">
            Abra o link de confirmação no mesmo navegador e dispositivo em que você se
            cadastrou. Se já tentou por lá, peça um novo link com seu e-mail:
          </p>
          <form onSubmit={onResend} className="space-y-4" noValidate>
            <Field label="E-mail" error={resendError ?? undefined}>
              <Input
                type="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={resendEmail}
                onChange={(event) => setResendEmail(event.target.value)}
              />
            </Field>
            <Button type="submit" loading={resendState === 'sending'} className="w-full">
              Enviar um novo link
            </Button>
          </form>
          {resendState === 'sent' && (
            <Alert variant="success" title="E-mail enviado">
              Enviamos um novo link. Abra-o neste mesmo navegador.
            </Alert>
          )}
          <p className="text-center text-sm text-slate-600">
            Já confirmou antes?{' '}
            <Link to="/login" className="font-medium text-emerald-700 hover:underline">
              Entrar
            </Link>
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-500">
          {isLoading
            ? 'Verificando o link de acesso…'
            : 'Se esta tela não avançar, o link expirou ou já foi usado. Solicite um novo na tela de entrada.'}
        </p>
      )}
    </AuthLayout>
  );
}

function describeUrlError(description: string | null, code: string | null): string {
  if (description) {
    const text = description.replaceAll('+', ' ');
    if (/expired/i.test(text)) {
      return 'O link expirou. Peça um novo link abaixo com seu e-mail.';
    }
    return text;
  }
  if (code) return `O Supabase rejeitou o link (código ${code}). Peça um novo link abaixo.`;
  return 'O Supabase rejeitou o link. Peça um novo link abaixo.';
}

function describeExchangeError(message: string): string {
  if (/code verifier|verifier/i.test(message)) {
    return 'O link foi aberto em outro navegador ou dispositivo, diferente do cadastro, e por isso não foi possível concluir. Abra-o no mesmo navegador e dispositivo em que você se cadastrou, ou peça um novo link abaixo e abra-o por lá.';
  }
  if (/expired|expir/i.test(message)) {
    return 'O link expirou. Peça um novo link abaixo com seu e-mail.';
  }
  if (/invalid|already used|used/i.test(message)) {
    return 'O link já foi usado ou não é válido. Peça um novo link abaixo, ou entre se sua conta já estiver confirmada.';
  }
  return message;
}
