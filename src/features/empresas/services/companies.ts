import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { Company, CompanyMember, Profile, Role } from '@/types/database';

/**
 * Servicio de empresas y miembros (Etapa 2).
 *
 * Flujo de alta de empresa (lo ejecuta el usuario que se registra):
 *   1. INSERT en companies (la política RLS lo permite a cualquier
 *      usuario autenticado).
 *   2. INSERT del propio perfil (política RLS: id = auth.uid()).
 *   3. SELECT public.seed_system_roles(company_id): crea los 5 roles
 *      del sistema (función SECURITY DEFINER, migración 002).
 *   4. INSERT en user_roles con el rol 'administrador' (la política RLS
 *      permite el "bootstrap": asignarse administrador cuando la empresa
 *      aún no tiene ninguno).
 *
 * Todo pasa por RLS: un usuario no puede crear perfiles ni asignar roles
 * en una empresa que no es la suya.
 */

export interface CreateCompanyInput {
  legalName: string;
  tradeName?: string;
  cnpj?: string;
  email: string;
  phone?: string;
  addressCity?: string;
  addressState?: string;
  creciJuridico?: string;
}

export async function createCompanyWithAdminProfile(input: CreateCompanyInput): Promise<Company> {
  const supabase = requireSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('No hay sesión autenticada.');

  // El id se genera en el cliente y el INSERT va SIN .select(): la
  // política de SELECT de companies exige ser miembro de la empresa
  // (current_company_id()), y el creador aún no tiene perfil, así que
  // un INSERT ... RETURNING viola RLS ("new row violates row-level
  // security policy for table companies"). Mismo patrón que el lead
  // público del portal (Etapa 13).
  const companyId = crypto.randomUUID();
  const { error: companyError } = await supabase.from('companies').insert({
    id: companyId,
    legal_name: input.legalName,
    trade_name: input.tradeName || null,
    cnpj: input.cnpj || null,
    email: input.email,
    phone: input.phone || null,
    address_city: input.addressCity || 'Campo Grande',
    address_state: input.addressState || 'MS',
    creci_juridico: input.creciJuridico || null,
    status: 'active',
  });
  if (companyError) throw new Error(errorMessage(companyError));

  const { error: profileError } = await supabase.from('profiles').insert({
    id: user.id,
    company_id: companyId,
    full_name: (user.user_metadata?.full_name as string | undefined) || user.email || 'Usuario',
    email: user.email,
    status: 'active',
  });
  if (profileError) throw new Error(errorMessage(profileError));

  const { error: seedError } = await supabase.rpc('seed_system_roles', {
    p_company_id: companyId,
  });
  if (seedError) throw new Error(errorMessage(seedError));

  const { data: adminRole, error: roleError } = await supabase
    .from('roles')
    .select('id')
    .eq('company_id', companyId)
    .eq('name', 'administrador')
    .single();
  if (roleError) throw new Error(errorMessage(roleError));

  const { error: userRoleError } = await supabase.from('user_roles').insert({
    company_id: companyId,
    user_id: user.id,
    role_id: (adminRole as { id: string }).id,
    assigned_by: user.id,
  });
  if (userRoleError) throw new Error(errorMessage(userRoleError));

  // Ya con perfil, la política de SELECT permite leer la empresa creada.
  const { data: company, error: readError } = await supabase
    .from('companies')
    .select('*')
    .eq('id', companyId)
    .single();
  if (readError) throw new Error(errorMessage(readError));
  return company as Company;
}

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

/** Unirse a una empresa con invitación (llama a la función join_company). */
export async function joinCompany(companyId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc('join_company', { p_company_id: companyId });
  if (error) throw new Error(errorMessage(error));
}

/** Miembros de la empresa con sus roles (solo los ve un miembro de la empresa). */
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

/** Roles de la empresa (del sistema y personalizados). */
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

/** Cambia el estado de un miembro (suspender/reactivar). Borrado lógico, no físico. */
export async function updateMemberStatus(
  memberId: string,
  status: 'active' | 'suspended' | 'inactive',
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('profiles').update({ status }).eq('id', memberId);
  if (error) throw new Error(errorMessage(error));
}
