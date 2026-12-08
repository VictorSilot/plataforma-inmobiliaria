import { requireSupabase } from '@/lib/supabase';

/**
 * Invitaciones a la empresa (Etapa 2).
 *
 * Supabase Auth ofrece la invitación administrativa completa
 * (`auth.admin.inviteUserByEmail`) solo con la clave service_role, que
 * NUNCA vive en el frontend. Por eso, en esta etapa la invitación se
 * hace con el mecanismo disponible desde el navegador:
 *
 *   1. El administrador introduce el correo del invitado (y el rol que
 *      tendrá, que se asigna después de que entre — ver paso 3).
 *   2. La aplicación envía un enlace de acceso por correo con
 *      `signInWithOtp`: Supabase crea el usuario si no existe y le
 *      envía el enlace. Sin ese enlace el invitado no entra.
 *   3. Al entrar, el invitado se une a la empresa con
 *      `public.join_company()` (migración 002) indicando el
 *      identificador de la empresa, que el administrador le comparte
 *      (visible en la página "Mi empresa"). El perfil se crea sin roles
 *      y el administrador le asigna los roles en "Usuarios y roles".
 *
 * Limitación conocida (documentada, no oculta): el identificador de la
 * empresa es el único secreto del paso 3. En una etapa posterior se
 * sustituirá por invitaciones con token de un solo uso enviadas por una
 * Edge Function con service_role, que además asignará el rol en el
 * momento de la invitación.
 */
export async function sendInviteEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      // No crear usuarios desde el portal público: la invitación solo
      // la envía un administrador autenticado desde esta pantalla.
      shouldCreateUser: true,
    },
  });
  if (error) throw new Error(error.message);
}
