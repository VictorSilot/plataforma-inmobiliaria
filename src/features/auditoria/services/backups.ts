import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { BACKUP_RESTORE_DISCLAIMER, type Backup, type BackupVerification } from '../types';

/**
 * Servicio del panel de respaldos (Etapa 15).
 *
 * Lee la tabla `backups` (§18.2): el REGISTRO y el estado de los
 * respaldos, no el mecanismo. Los respaldos los ejecuta la plataforma
 * (Supabase / trabajo programado, arquitectura §14) y los registra
 * vía service_role; desde la app solo se leen (política de la
 * migración 015: solo admin/financiero).
 *
 * VERIFICACIÓN HONESTA: `verifyBackup` es una función pura que revisa
 * SOLO los metadatos registrados. Nunca afirma que se restauró nada:
 * no hay proyecto de Supabase todavía (decisión 2, pendiente de
 * Victor) y, por tanto, no existe ninguna copia que restaurar ni
 * ningún entorno aislado donde probarla. El panel lo dice siempre.
 */

/** Respaldos registrados de la empresa, del más reciente al más antiguo. */
export async function listBackups(companyId: string): Promise<Backup[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('backups')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as Backup[];
}

/**
 * Verifica un respaldo a partir de sus metadatos registrados.
 * Función pura (sin acceso a red ni a Storage): lo que comprueba es
 * solo lo que la tabla `backups` dice del respaldo.
 */
export function verifyBackup(backup: Backup): BackupVerification {
  const checks: BackupVerification['checks'] = [];

  if (backup.status === 'failed') {
    checks.push({
      label: 'Estado registrado',
      passed: false,
      detail: `El respaldo terminó en estado FALLIDO${backup.error_message ? `: ${backup.error_message}` : '.'}`,
    });
    return {
      backupId: backup.id,
      verdict: 'respaldo_fallido',
      checks,
      restoreDisclaimer: BACKUP_RESTORE_DISCLAIMER,
    };
  }
  if (backup.status !== 'done') {
    checks.push({
      label: 'Estado registrado',
      passed: false,
      detail: `El respaldo está en estado «${backup.status}»: todavía no terminó, no hay nada que verificar.`,
    });
    return {
      backupId: backup.id,
      verdict: 'respaldo_no_terminado',
      checks,
      restoreDisclaimer: BACKUP_RESTORE_DISCLAIMER,
    };
  }

  checks.push({
    label: 'Estado registrado',
    passed: true,
    detail: 'El respaldo terminó en estado «Completado».',
  });
  checks.push({
    label: 'Ruta de almacenamiento registrada',
    passed: Boolean(backup.storage_path),
    detail: backup.storage_path
      ? `Ruta registrada: ${backup.storage_path}.`
      : 'No hay ruta de almacenamiento registrada: no se sabe dónde está la copia.',
  });
  checks.push({
    label: 'Tamaño registrado',
    passed: typeof backup.size_bytes === 'number' && backup.size_bytes > 0,
    detail:
      typeof backup.size_bytes === 'number' && backup.size_bytes > 0
        ? `Tamaño registrado: ${backup.size_bytes} bytes.`
        : 'No hay tamaño registrado: no se puede comprobar que la copia tenga contenido.',
  });
  checks.push({
    label: 'Fechas de inicio y fin',
    passed: Boolean(backup.started_at && backup.finished_at),
    detail:
      backup.started_at && backup.finished_at
        ? `Inicio ${backup.started_at} — fin ${backup.finished_at}.`
        : 'Faltan las fechas de inicio o de fin del respaldo.',
  });

  const allPassed = checks.every((check) => check.passed);
  return {
    backupId: backup.id,
    verdict: allPassed ? 'metadatos_correctos' : 'metadatos_incompletos',
    checks,
    restoreDisclaimer: BACKUP_RESTORE_DISCLAIMER,
  };
}
