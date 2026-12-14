import { requireSupabase } from '@/lib/supabase';

/**
 * Serviço de autenticação (Supabase Auth, e-mail + senha).
 * A sessão é gerenciada pelo supabase-js (tokens no armazenamento seguro do
 * navegador); esta camada apenas envolve as chamadas e normaliza os erros.
 */

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(mapAuthError(error.message));
}

export async function signUpWithPassword(
  fullName: string,
  email: string,
  password: string,
): Promise<{ needsConfirmation: boolean }> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      // O link de confirmação volta para a aplicação; sem convite
      // resgatado, o usuário cai em /convite (acesso só por convite).
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
  if (error) throw new Error(mapAuthError(error.message));
  // Se a confirmação por e-mail estiver ativada, ainda não há sessão.
  return { needsConfirmation: !data.session };
}

/**
 * Reenvia o e-mail de confirmação do cadastro. Útil quando o link
 * anterior expirou, já foi usado ou foi aberto em outro navegador/dispositivo
 * (a troca PKCE precisa do navegador do cadastro).
 */
export async function resendConfirmationEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
  if (error) throw new Error(mapAuthError(error.message));
}

export async function signOut(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(mapAuthError(error.message));
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/restablecer`,
  });
  if (error) throw new Error(mapAuthError(error.message));
}

export async function updatePassword(newPassword: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(mapAuthError(error.message));
}

/** Mensagens de erro do Auth traduzidas para um português legível. */
function mapAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return 'E-mail ou senha incorretos.';
  }
  if (/user already registered/i.test(message)) {
    return 'Já existe uma conta com esse e-mail. Tente entrar ou recuperar a senha.';
  }
  if (/password should be at least/i.test(message)) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (/email.*rate limit|rate limit/i.test(message)) {
    return 'Foram enviados e-mails demais. Aguarde alguns minutos e tente de novo.';
  }
  if (/expired/i.test(message)) {
    return 'O link expirou. Solicite um novo.';
  }
  return message;
}
