/**
 * Tipos del módulo de auditoría, respaldos y LGPD (Etapa 15).
 *
 * `audit_log` (§18.1) ya existe desde la migración 001; `backups`
 * (§18.2) y `notifications` (§18.3) llegan en la migración 015, junto
 * con el trigger `audit_record_change()` que escribe en audit_log.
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
  /** Nombre del actor, resuelto en JavaScript desde profiles. */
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
 * Resultado HONESTO de la verificación de un respaldo: revisa SOLO
 * los metadatos registrados en la tabla `backups`. NUNCA afirma que
 * se restauró nada: verificar un respaldo exige restaurar la copia
 * en un entorno aislado, y eso requiere un proyecto de Supabase, que
 * todavía no existe (decisión 2 del plan, pendiente de Victor).
 */
export interface BackupVerification {
  backupId: string;
  verdict: BackupVerifyVerdict;
  checks: Array<{ label: string; passed: boolean; detail: string }>;
  /** Advertencia fija: ninguna verificación de metadatos es una prueba de restauración. */
  restoreDisclaimer: string;
}

export const BACKUP_RESTORE_DISCLAIMER =
  'Esta verificación revisa solo los metadatos registrados del respaldo (estado, ruta, tamaño y fechas). ' +
  'NO se restauró ninguna copia: una prueba de restauración real exige un proyecto de Supabase y un entorno ' +
  'aislado, que todavía no existen (decisión 2 del plan, pendiente de Victor). Un respaldo no probado no es ' +
  'un respaldo: la prueba debe hacerse antes de confiar en él. Ver docs/operacion.md.';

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
  insert: 'Creación',
  update: 'Edición',
  delete: 'Eliminación',
  login: 'Inicio de sesión',
  export: 'Exportación',
  view: 'Consulta',
};

export const BACKUP_STATUS_LABELS: Record<BackupStatus, string> = {
  scheduled: 'Programado',
  running: 'En curso',
  done: 'Completado',
  failed: 'Fallido',
};

export const BACKUP_TYPE_LABELS: Record<BackupType, string> = {
  full: 'Completo',
  incremental: 'Incremental',
  manual: 'Manual',
};

/** Tablas de negocio con trigger de auditoría (migración 015). */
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
