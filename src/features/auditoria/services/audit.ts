import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { AuditAction, AuditEntry, AuditFilters } from '../types';

/**
 * Servicio del visor de auditoría (Etapa 15).
 *
 * Lee `audit_log` (§18.1), tabla de solo inserción: el trigger
 * `audit_record_change()` (migración 015) escribe cada INSERT/UPDATE/
 * DELETE de las 9 tablas principales de negocio con actor, fecha,
 * tabla, id de registro y datos anterior/nuevo. La app solo lee:
 * `authenticated` no tiene INSERT/UPDATE/DELETE sobre audit_log (las
 * políticas de 001/002 y la revisión de la Etapa 15 lo impiden).
 *
 * La vista está restringida por rol en la interfaz (RequireRole:
 * admin/financiero) y por RLS en la base (solo la propia empresa).
 * El nombre del actor se resuelve en JavaScript desde profiles, como
 * hace el enriquecimiento de visitas en la Etapa 5.
 */

interface ActorRow {
  id: string;
  full_name: string;
}

async function resolveActorNames(entries: AuditEntry[]): Promise<AuditEntry[]> {
  const actorIds = [
    ...new Set(entries.map((e) => e.actor_id).filter((id): id is string => id !== null)),
  ];
  if (actorIds.length === 0) return entries;
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', actorIds);
  if (error) throw new Error(errorMessage(error));
  const byId = new Map((data as ActorRow[]).map((row) => [row.id, row.full_name]));
  return entries.map((entry) => ({
    ...entry,
    actor_name: entry.actor_id ? (byId.get(entry.actor_id) ?? null) : null,
  }));
}

/** Lista entradas de auditoría de la empresa, con filtros opcionales. */
export async function listAuditEntries(
  companyId: string,
  filters: AuditFilters = {},
): Promise<AuditEntry[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('audit_log')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (filters.actorId) query = query.eq('actor_id', filters.actorId);
  if (filters.tableName) query = query.eq('table_name', filters.tableName);
  if (filters.action) query = query.eq('action', filters.action as AuditAction);
  if (filters.from) query = query.gte('created_at', filters.from);
  if (filters.to) query = query.lte('created_at', filters.to);
  const { data, error } = await query;
  if (error) throw new Error(errorMessage(error));
  return resolveActorNames((data ?? []) as AuditEntry[]);
}

/** Una entrada de auditoría por id (para ver el detalle de old/new_data). */
export async function getAuditEntry(
  companyId: string,
  entryId: string,
): Promise<AuditEntry | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .eq('company_id', companyId)
    .eq('id', entryId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const [resolved] = await resolveActorNames([data as AuditEntry]);
  return resolved;
}

/** Usuarios de la empresa (para el filtro por usuario del visor). */
export async function listAuditActors(companyId: string): Promise<ActorRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('company_id', companyId)
    .order('full_name');
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as ActorRow[];
}
