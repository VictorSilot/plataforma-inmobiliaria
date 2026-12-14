import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import type { AuditAction, AuditEntry, AuditFilters } from '../types';

/**
 * Serviço do visualizador de auditoria (Etapa 15).
 *
 * Lê `audit_log` (§18.1), tabela de apenas inserção: o trigger
 * `audit_record_change()` (migração 015) escreve cada INSERT/UPDATE/
 * DELETE das 9 tabelas principais de negócio com ator, data,
 * tabela, id de registro e dados anterior/novo. A app apenas lê:
 * `authenticated` não tem INSERT/UPDATE/DELETE sobre audit_log (as
 * políticas de 001/002 e a revisão da Etapa 15 o impedem).
 *
 * A visualização está restrita por função na interface (RequireRole:
 * admin/financeiro) e por RLS no banco (apenas a própria empresa).
 * O nome do ator se resolve em JavaScript a partir de profiles, como
 * faz o enriquecimento de visitas na Etapa 5.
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

/** Lista registros de auditoria da empresa, com filtros opcionais. */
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
  // Teto de segurança (Complemento §29): o log de auditoria só cresce;
  // a tela mostra os 200 registros recentes que casam com os filtros
  // (mesmo padrão do centro de notificações). Refinar os filtros
  // (ator/tabela/período) alcança registros mais antigos.
  const { data, error } = await query.limit(200);
  if (error) throw new Error(errorMessage(error));
  return resolveActorNames((data ?? []) as AuditEntry[]);
}

/** Um registro de auditoria por id (para ver o detalhe de old/new_data). */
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

/** Usuários da empresa (para o filtro por usuário do visualizador). */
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
