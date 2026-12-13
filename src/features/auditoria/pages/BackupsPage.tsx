import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards/RequireRole';
import { Alert, Badge, Button, Card, CardBody, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useBackups, useVerifyBackup } from '../hooks';
import { BACKUP_STATUS_LABELS, BACKUP_TYPE_LABELS, type BackupVerification } from '../types';

const VERDICT_LABELS: Record<BackupVerification['verdict'], string> = {
  metadatos_correctos: 'Metadados corretos',
  metadatos_incompletos: 'Metadados incompletos',
  respaldo_fallido: 'Backup falhou',
  respaldo_no_terminado: 'Backup não concluído',
};

export function BackupsPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: backups, isLoading, isError, error } = useBackups(companyId);
  const verify = useVerifyBackup();
  const [result, setResult] = useState<BackupVerification | null>(null);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        Você ainda não tem empresa. Crie uma empresa para ver os backups.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Backups</h1>
          <p className="mt-1 text-sm text-slate-500">
            Status dos backups do banco de dados registrados pela plataforma. Os backups
            são executados pela plataforma (Supabase / tarefa agendada), não por esta tela: aqui apenas
            consulta-se o registro deles e se revisam seus metadados.
          </p>
        </div>

        <Alert
          variant="warning"
          title="A verificação desta tela NÃO é um teste de restauração"
        >
          Verificar um backup exige restaurá-lo em um ambiente isolado e comprovar que os dados
          estão íntegros e que a aplicação sobe a partir da cópia. Isso requer um projeto do
          Supabase, que ainda não existe (decisão 2 do plano, pendente do Victor). Até que esse
          teste seja feito, nenhum backup desta lista deve ser considerado testado. Ver
          docs/operacion.md.
        </Alert>

        <Card>
          <CardBody>
            {isLoading && <p className="text-sm text-slate-500">Carregando backups…</p>}
            {isError && (
              <Alert variant="error">Não foi possível carregar os backups: {error.message}</Alert>
            )}
            {!isLoading && !isError && (!backups || backups.length === 0) && (
              <p className="text-sm text-slate-500">
                Ainda não há nenhum backup registrado. Os backups são registrados automaticamente quando
                a plataforma os executa (Supabase PITR e dumps agendados, arquitetura §14).
              </p>
            )}
            {backups && backups.length > 0 && (
              <Table headers={['Data', 'Tipo', 'Status', 'Tamanho', 'Caminho', 'Ação']}>
                {backups.map((backup) => (
                  <TableRow key={backup.id}>
                    <TableCell>{formatDateTime(backup.created_at)}</TableCell>
                    <TableCell>{BACKUP_TYPE_LABELS[backup.type]}</TableCell>
                    <TableCell>
                      <Badge>{BACKUP_STATUS_LABELS[backup.status]}</Badge>
                    </TableCell>
                    <TableCell>
                      {typeof backup.size_bytes === 'number'
                        ? `${(backup.size_bytes / 1024).toFixed(1)} KB`
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{backup.storage_path ?? '—'}</code>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="secondary"
                        disabled={verify.isPending}
                        onClick={() => {
                          setResult(null);
                          verify.mutate(backup, { onSuccess: (value) => setResult(value) });
                        }}
                      >
                        Verificar backup
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
          </CardBody>
        </Card>

        {verify.isError && (
          <Alert variant="error">Não foi possível verificar o backup: {verify.error.message}</Alert>
        )}

        {result && (
          <Card>
            <CardBody>
              <h2 className="text-lg font-semibold text-slate-900">
                Resultado da verificação: {VERDICT_LABELS[result.verdict]}
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {result.checks.map((check) => (
                  <li key={check.label} className="flex gap-2">
                    <span aria-hidden>{check.passed ? '✓' : '✗'}</span>
                    <span>
                      <strong>{check.label}:</strong> {check.detail}
                    </span>
                  </li>
                ))}
              </ul>
              <Alert variant="warning" title="Sem teste de restauração">
                {result.restoreDisclaimer}
              </Alert>
            </CardBody>
          </Card>
        )}
      </div>
    </RequireRole>
  );
}
