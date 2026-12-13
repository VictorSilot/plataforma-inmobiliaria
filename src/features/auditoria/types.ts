/**
 * Tipos do módulo de auditoria, backups e LGPD (Etapa 15).
 *
 * `audit_log` (§18.1) já existe desde a migração 001; `backups`
 * (§18.2) e `notifications` (§18.3) chegam na migração 015, junto
 * com o trigger `audit_record_change()` que escreve em audit_log.
 */

export type AuditAction = 'insert' | 'update' | 'delete' | 'login' | 'export' | 'view';

export interface AuditEntry {
  id: string;
  company_id: string;
  actor_id: string | null;
  action: AuditAction;
  table_name: string;
  record_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
  /** Nome do ator, resolvido em JavaScript a partir de profiles. */
  actor_name?: string | null;
}

export interface AuditFilters {
  actorId?: string;
  tableName?: string;
  action?: AuditAction | '';
  from?: string;
  to?: string;
}

export type BackupType = 'full' | 'incremental' | 'manual';
export type BackupStatus = 'scheduled' | 'running' | 'done' | 'failed';

export interface Backup {
  id: string;
  company_id: string | null;
  type: BackupType;
  status: BackupStatus;
  storage_path: string | null;
  size_bytes: number | null;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export type BackupVerifyVerdict =
  'metadatos_correctos' | 'metadatos_incompletos' | 'respaldo_fallido' | 'respaldo_no_terminado';

/**
 * Resultado HONESTO da verificação de um backup: revisa APENAS
 * os metadados registrados na tabela `backups`. NUNCA afirma que
 * se restaurou nada: verificar um backup exige restaurar a cópia
 * em um ambiente isolado, e isso requer um projeto de Supabase, que
 * ainda não existe (decisão 2 do plano, pendente de Victor).
 */
export interface BackupVerification {
  backupId: string;
  verdict: BackupVerifyVerdict;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
  /** Advertência fixa: nenhuma verificação de metadados é um teste de restauração. */
  restoreDisclaimer: string;
}

export const BACKUP_RESTORE_DISCLAIMER =
  'Esta verificação revisa apenas os metadados registrados do backup (status, caminho, tamanho e datas). ' +
  'NENHUMA cópia foi restaurada: um teste de restauração real exige um projeto do Supabase e um ambiente ' +
  'isolado, que ainda não existem (decisão 2 do plano, pendente do Victor). Um backup não testado não é ' +
  'um backup: o teste deve ser feito antes de confiar nele. Ver docs/operacion.md.';

export type NotificationType =
  'task' | 'payment' | 'contract' | 'visit' | 'case' | 'system' | 'other';
export type NotificationStatus = 'unread' | 'read' | 'archived';

export interface AppNotification {
  id: string;
  company_id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string | null;
  payload: Record<string, unknown>;
  related_entity_type: string | null;
  related_entity_id: string | null;
  status: NotificationStatus;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  insert: 'Criação',
  update: 'Edição',
  delete: 'Exclusão',
  login: 'Início de sessão',
  export: 'Exportação',
  view: 'Consulta',
};

export const BACKUP_STATUS_LABELS: Record<BackupStatus, string> = {
  scheduled: 'Agendado',
  running: 'Em andamento',
  done: 'Concluído',
  failed: 'Falhou',
};

export const BACKUP_TYPE_LABELS: Record<BackupType, string> = {
  full: 'Completo',
  incremental: 'Incremental',
  manual: 'Manual',
};

/** Tabelas de negócio com trigger de auditoria (migração 015). */
export const AUDITED_TABLES = [
  'contacts',
  'properties',
  'contracts',
  'rental_contracts',
  'rent_payments',
  'owner_settlements',
  'financial_transactions',
  'valuations',
  'judicial_cases',
] as const;
