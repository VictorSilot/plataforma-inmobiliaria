import { requireSupabase } from '@/lib/supabase';

/**
 * Servicio de autenticación (Supabase Auth, correo + contraseña).
 * La sesión la gestiona supabase-js (tokens en almacenamiento seguro del
 * navegador); esta capa solo envuelve las llamadas y normaliza errores.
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
      // El enlace de confirmación vuelve a la aplicación, que completa
      // el alta de empresa si hace falta.
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
  if (error) throw new Error(mapAuthError(error.message));
  // Si la confirmación por correo está activada, no hay sesión todavía.
  return { needsConfirmation: !data.session };
}

/**
 * Reenvía el correo de confirmación de registro. Útil cuando el enlace
 * anterior caducó, ya se usó o se abrió en otro navegador/dispositivo
 * (el canje PKCE necesita el navegador del registro).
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

/** Mensajes de error de Auth traducidos a español legible. */
function mapAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return 'Correo o contraseña incorrectos.';
  }
  if (/user already registered/i.test(message)) {
    return 'Ya existe una cuenta con ese correo. Intenta iniciar sesión o recuperar la contraseña.';
  }
  if (/password should be at least/i.test(message)) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (/email.*rate limit|rate limit/i.test(message)) {
    return 'Se enviaron demasiados correos. Espera unos minutos e inténtalo de nuevo.';
  }
  if (/expired/i.test(message)) {
    return 'El enlace caducó. Solicita uno nuevo.';
  }
  return message;
}
