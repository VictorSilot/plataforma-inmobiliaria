/**
 * Tipos de la base de datos (Etapa 2).
 *
 * Estos tipos son manuales y cubren solo las tablas que usa la Etapa 2
 * (companies, profiles, roles, user_roles). En una etapa posterior se
 * generaran desde Supabase (`supabase gen types typescript`) y este
 * archivo se sustituira por el generado. Los nombres y columnas coinciden
 * con docs/modelo-de-datos.md y con db/migrations/001 y 002.
 */

export type CompanyStatus = 'active' | 'suspended' | 'cancelled';
export type ProfileStatus = 'active' | 'invited' | 'suspended' | 'inactive';

export interface Company {
  id: string;
  legal_name: string;
  trade_name: string | null;
  cnpj: string | null;
  email: string;
  phone: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_neighborhood: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip_code: string | null;
  creci_juridico: string | null;
  logo_storage_path: string | null;
  settings: Record<string, unknown>;
  status: CompanyStatus;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  company_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_storage_path: string | null;
  job_title: string | null;
  /** Preferencias de interfaz y consentimiento LGPD (ver PerfilPage). */
  preferences: Record<string, unknown>;
  status: ProfileStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  company_id: string;
  /** Nome em espanhol (dado): administrador, corredor, asistente, financiero, perito. */
  name: string;
  description: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserRole {
  id: string;
  company_id: string;
  user_id: string;
  role_id: string;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Um membro da empresa com seus roles resueltos (lista de Usuarios). */
export interface CompanyMember extends Profile {
  roles: Role[];
}

/**
 * Convite único por pessoa (migração 017). O código em claro nunca é
 * guardado: só o hash SHA-256 em code_hash.
 */
export interface CompanyInvite {
  id: string;
  company_id: string;
  code_hash: string;
  /** Nome do perfil em espanhol (dado): administrador, corredor, asistente, financiero, perito. */
  role_name: string;
  email: string | null;
  created_by: string | null;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  revoked_at: string | null;
  created_at: string;
}
