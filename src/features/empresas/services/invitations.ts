import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { CompanyInvite } from '@/types/database';

/**
 * Convites únicos por pessoa (migração 017, decisão de Victor 2026-12-13).
 *
 * Substitui o mecanismo v1, em que a pessoa convidada entrava com o
 * identificador da empresa (um único segredo compartilhado). Agora:
 *
 *   1. O administrador gera um código único por pessoa, com o perfil
 *      definido no convite, e-mail opcional e vencimento
 *      (create_company_invite). O código em claro aparece UMA vez;
 *      no banco fica só o hash SHA-256.
 *   2. A pessoa convidada cria sua conta (ou entra pelo link de acesso
 *      enviado por e-mail) e resgata o código
 *      (redeem_company_invite): o perfil dela é criado na empresa já
 *      com o perfil do convite. O código é de uso único.
 *   3. O administrador pode revogar um convite pendente; o histórico
 *      (pendentes, usados, revogados, vencidos) fica visível para ele.
 *
 * O e-mail de acesso (signInWithOtp) continua existindo como ajuda
 * para a pessoa entrar, mas quem dá acesso à empresa é só o código.
 */

export type InviteStatus = 'pending' | 'used' | 'revoked' | 'expired';

export function inviteStatus(invite: CompanyInvite, now = new Date()): InviteStatus {
  if (invite.used_at) return 'used';
  if (invite.revoked_at) return 'revoked';
  if (new Date(invite.expires_at).getTime() <= now.getTime()) return 'expired';
  return 'pending';
}

/**
 * Gera um convite único e devolve o código em claro (XXXX-XXXX-XXXX).
 * Só administradores da empresa conseguem (validado na função SQL).
 */
export async function createCompanyInvite(input: {
  /** Nome do perfil em espanhol (dado): administrador, corredor, asistente, financiero, perito. */
  roleName: string;
  email?: string;
  expiresDays?: number;
}): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('create_company_invite', {
    p_role_name: input.roleName,
    p_email: input.email?.trim() ? input.email.trim() : null,
    p_expires_days: input.expiresDays ?? 7,
  });
  if (error) throw new Error(inviteErrorMessage(error));
  return data as string;
}

/** Convites da empresa (só o administrador os vê, por RLS), recentes primeiro. */
export async function listCompanyInvites(companyId: string): Promise<CompanyInvite[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('company_invites')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as CompanyInvite[];
}

/** Revoga um convite pendente (não apaga: fica no histórico). */
export async function revokeCompanyInvite(inviteId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('company_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', inviteId)
    .is('used_at', null)
    .is('revoked_at', null);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Resgata um código de convite: cria o perfil do usuário na empresa e
 * atribui o perfil definido no convite. Erros em pt-BR.
 */
export async function redeemCompanyInvite(code: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('redeem_company_invite', { p_code: code.trim() });
  if (error) throw new Error(inviteErrorMessage(error));
}

/** Traduz os prefixos estáveis de erro das funções SQL para pt-BR. */
export function inviteErrorMessage(error: unknown): string {
  const raw = errorMessage(error);
  if (raw.includes('invite_invalid')) {
    return 'Código de convite inválido. Confira o código e tente de novo.';
  }
  if (raw.includes('invite_used')) {
    return 'Este código de convite já foi utilizado. Peça um novo ao administrador.';
  }
  if (raw.includes('invite_revoked')) {
    return 'Este código de convite foi revogado. Peça um novo ao administrador.';
  }
  if (raw.includes('invite_expired')) {
    return 'Este código de convite venceu. Peça um novo ao administrador.';
  }
  if (raw.includes('invite_email_mismatch')) {
    return 'Este convite foi gerado para outro e-mail. Entre com o e-mail convidado ou peça um novo convite.';
  }
  if (raw.includes('invite_already_member')) {
    return 'Você já pertence a uma empresa. Para trocar de empresa, fale com o administrador.';
  }
  if (raw.includes('invite_company_inactive')) {
    return 'A empresa deste convite não está ativa. Fale com o administrador.';
  }
  if (raw.includes('invite_not_admin')) {
    return 'Só um administrador da empresa pode gerar convites.';
  }
  if (raw.includes('invite_invalid_role')) {
    return 'Perfil do convite inválido.';
  }
  if (raw.includes('invite_no_session')) {
    return 'Sua sessão expirou. Entre novamente e tente de novo.';
  }
  return raw;
}

/**
 * Envia o link de acesso por e-mail (Supabase Auth). É só uma ajuda
 * para a pessoa convidada entrar/criar a conta; o acesso à empresa
 * quem dá é o código de convite único.
 */
export async function sendInviteEmail(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
      shouldCreateUser: true,
    },
  });
  if (error) throw new Error(error.message);
}
