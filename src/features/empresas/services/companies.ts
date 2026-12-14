import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Company, CompanyMember, Profile, Role } from '@/types/database';

/**
 * Serviço da empresa e de seus membros (Etapa 2; Complemento §28).
 *
 * UMA SÓ IMOBILIÁRIA (Mariel López – Corretora de Imóveis): este
 * serviço NÃO cria empresas. O cadastro de novas empresas e o registro
 * empresarial foram removidos da interface e das rotas; a entrada de
 * novos usuários é somente pelo código de convite único do
 * administrador (services/invitations.ts, migração 017).
 *
 * O que fica aqui é a gestão da empresa existente: editar seus dados
 * (página "Minha empresa"), listar membros/perfis e atribuir ou
 * remover perfis. Tudo passa por RLS (company_id continua no modelo;
 * nada de tabelas/colunas foi apagado).
 */

export async function updateCompany(
  companyId: string,
  input: Partial<
    Pick<
      Company,
      | 'legal_name'
      | 'trade_name'
      | 'cnpj'
      | 'email'
      | 'phone'
      | 'address_city'
      | 'address_state'
      | 'creci_juridico'
    >
  >,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('companies').update(input).eq('id', companyId);
  if (error) throw new Error(errorMessage(error));
}

/** Membros da empresa com seus perfis (só um membro da empresa os vê). */
export async function listCompanyMembers(companyId: string): Promise<CompanyMember[]> {
  const supabase = requireSupabase();
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('*')
    .eq('company_id', companyId)
    .order('full_name');
  if (profilesError) throw new Error(errorMessage(profilesError));

  const { data: userRoles, error: rolesError } = await supabase
    .from('user_roles')
    .select('user_id, roles(*)')
    .eq('company_id', companyId);
  if (rolesError) throw new Error(errorMessage(rolesError));

  const rolesByUser = new Map<string, Role[]>();
  for (const row of (userRoles ?? []) as unknown as Array<{
    user_id: string;
    roles: Role | null;
  }>) {
    if (!row.roles) continue;
    const list = rolesByUser.get(row.user_id) ?? [];
    list.push(row.roles);
    rolesByUser.set(row.user_id, list);
  }

  return ((profiles ?? []) as Profile[]).map((profile) => ({
    ...profile,
    roles: rolesByUser.get(profile.id) ?? [],
  }));
}

/** Perfis da empresa (do sistema e personalizados). */
export async function listCompanyRoles(companyId: string): Promise<Role[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('roles')
    .select('*')
    .eq('company_id', companyId)
    .order('name');
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Role[];
}

export async function assignRole(
  companyId: string,
  userId: string,
  roleId: string,
  assignedBy: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('user_roles')
    .insert({ company_id: companyId, user_id: userId, role_id: roleId, assigned_by: assignedBy });
  if (error) throw new Error(errorMessage(error));
}

export async function removeRole(companyId: string, userId: string, roleId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('user_roles')
    .delete()
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .eq('role_id', roleId);
  if (error) throw new Error(errorMessage(error));
}

/** Altera o status de um membro (suspender/reativar). Exclusão lógica, não física. */
export async function updateMemberStatus(
  memberId: string,
  status: 'active' | 'suspended' | 'inactive',
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('profiles').update({ status }).eq('id', memberId);
  if (error) throw new Error(errorMessage(error));
}
