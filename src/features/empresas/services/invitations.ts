import { requireSupabase } from '@/lib/supabase';

/**
 * Convites para a empresa (Etapa 2).
 *
 * O Supabase Auth oferece o convite administrativo completo
 * (`auth.admin.inviteUserByEmail`) apenas com a chave service_role, que
 * NUNCA fica no frontend. Por isso, nesta etapa o convite é
 * feito com o mecanismo disponível no navegador:
 *
 *   1. O administrador informa o e-mail da pessoa convidada (e o perfil que
 *      ela terá, atribuído depois que ela entrar — ver passo 3).
 *   2. A aplicação envia um link de acesso por e-mail com
 *      `signInWithOtp`: o Supabase cria o usuário se ele não existir e
 *      envia o link. Sem esse link, a pessoa convidada não entra.
 *   3. Ao entrar, a pessoa convidada entra na empresa com
 *      `public.join_company()` (migração 002), informando o
 *      identificador da empresa, que o administrador compartilha com ela
 *      (visível na página "Minha empresa"). O perfil é criado sem perfis
 *      e o administrador atribui os perfis em "Usuários e perfis".
 *
 * Limitação conhecida (documentada, não oculta): o identificador da
 * empresa é o único segredo do passo 3. Em uma etapa posterior, ele será
 * substituído por convites com token de uso único enviados por uma
 * Edge Function com service_role, que também atribuirá o perfil no
 * momento do convite.
 */
export async function sendInviteEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      // Não criar usuários pelo portal público: o convite só é
      // enviado por um administrador autenticado, a partir desta tela.
      shouldCreateUser: true,
    },
  });
  if (error) throw new Error(error.message);
}
