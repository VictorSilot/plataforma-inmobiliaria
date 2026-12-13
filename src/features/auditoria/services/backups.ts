import { requireSupabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/utils';
import { BACKUP_RESTORE_DISCLAIMER, type Backup, type BackupVerification } from '../types';

/**
 * Serviço do painel de backups (Etapa 15).
 *
 * Lê a tabela `backups` (§18.2): o REGISTRO e o status dos
 * backups, não o mecanismo. Os backups são executados pela plataforma
 * (Supabase / tarefa agendada, arquitetura §14) e os registra
 * via service_role; a partir do app só são lidos (política da
 * migração 015: apenas admin/financeiro).
 *
 * VERIFICAÇÃO HONESTA: `verifyBackup` é uma função pura que revisa
 * APENAS os metadados registrados. Nunca afirma que nada foi restaurado:
 * não há projeto de Supabase ainda (decisão 2, pendente de
 * Victor) y, portanto, não existe nenhuma cópia que restaurar nem
 * nenhum ambiente isolado onde testá-la. O painel diz isso sempre.
 */

/** Backups registrados da empresa, do mais recente ao mais antigo. */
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
 * Verifica um backup a partir de seus metadados registrados.
 * Função pura (sem acesso a rede nem ao Storage): o que comprova é
 * apenas o que a tabela `backups` diz do backup.
 */
export function verifyBackup(backup: Backup): BackupVerification {
  const checks: BackupVerification['checks'] = [];

  if (backup.status === 'failed') {
    checks.push({
      label: 'Status registrado',
      passed: false,
      detail: `O backup terminou com status FALHOU${backup.error_message ? `: ${backup.error_message}` : '.'}`,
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
      label: 'Status registrado',
      passed: false,
      detail: `O backup está com status «${backup.status}»: ainda não terminou, não há nada para verificar.`,
    });
    return {
      backupId: backup.id,
      verdict: 'respaldo_no_terminado',
      checks,
      restoreDisclaimer: BACKUP_RESTORE_DISCLAIMER,
    };
  }

  checks.push({
    label: 'Status registrado',
    passed: true,
    detail: 'O backup terminou com status «Concluído».',
  });
  checks.push({
    label: 'Caminho de armazenamento registrado',
    passed: Boolean(backup.storage_path),
    detail: backup.storage_path
      ? `Caminho registrado: ${backup.storage_path}.`
      : 'Não há caminho de armazenamento registrado: não se sabe onde está a cópia.',
  });
  checks.push({
    label: 'Tamanho registrado',
    passed: typeof backup.size_bytes === 'number' && backup.size_bytes > 0,
    detail:
      typeof backup.size_bytes === 'number' && backup.size_bytes > 0
        ? `Tamanho registrado: ${backup.size_bytes} bytes.`
        : 'Não há tamanho registrado: não é possível comprovar que a cópia tenha conteúdo.',
  });
  checks.push({
    label: 'Datas de início e fim',
    passed: Boolean(backup.started_at && backup.finished_at),
    detail:
      backup.started_at && backup.finished_at
        ? `Início ${backup.started_at} — fim ${backup.finished_at}.`
        : 'Faltam as datas de início ou de fim do backup.',
  });

  const allPassed = checks.every((check) => check.passed);
  return {
    backupId: backup.id,
    verdict: allPassed ? 'metadatos_correctos' : 'metadatos_incompletos',
    checks,
    restoreDisclaimer: BACKUP_RESTORE_DISCLAIMER,
  };
}
