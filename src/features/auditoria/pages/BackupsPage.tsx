import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards/RequireRole';
import { Alert, Badge, Button, Card, CardBody, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useBackups, useVerifyBackup } from '../hooks';
import { BACKUP_STATUS_LABELS, BACKUP_TYPE_LABELS, type BackupVerification } from '../types';

const VERDICT_LABELS: Record<BackupVerification['verdict'], string> = {
  metadatos_correctos: 'Metadatos correctos',
  metadatos_incompletos: 'Metadatos incompletos',
  respaldo_fallido: 'Respaldo fallido',
  respaldo_no_terminado: 'Respaldo sin terminar',
};

export function BackupsPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { data: backups, isLoading, isError, error } = useBackups(companyId);
  const verify = useVerifyBackup();
  const [result, setResult] = useState<BackupVerification | null>(null);

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        No tienes empresa todavía. Crea una empresa para ver los respaldos.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Respaldos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Estado de los respaldos de la base de datos registrados por la plataforma. Los respaldos
            los ejecuta la plataforma (Supabase / trabajo programado), no esta pantalla: aquí solo
            se consulta su registro y se revisan sus metadatos.
          </p>
        </div>

        <Alert
          variant="warning"
          title="La verificación de esta pantalla NO es una prueba de restauración"
        >
          Verificar un respaldo exige restaurarlo en un entorno aislado y comprobar que los datos
          están íntegros y que la aplicación arranca contra la copia. Eso requiere un proyecto de
          Supabase, que todavía no existe (decisión 2 del plan, pendiente de Victor). Hasta que esa
          prueba se haga, ningún respaldo de esta lista debe considerarse probado. Ver
          docs/operacion.md.
        </Alert>

        <Card>
          <CardBody>
            {isLoading && <p className="text-sm text-slate-500">Cargando respaldos…</p>}
            {isError && (
              <Alert variant="error">No se pudieron cargar los respaldos: {error.message}</Alert>
            )}
            {!isLoading && !isError && (!backups || backups.length === 0) && (
              <p className="text-sm text-slate-500">
                Todavía no hay ningún respaldo registrado. Los respaldos se registran solos cuando
                la plataforma los ejecuta (Supabase PITR y volcados programados, arquitectura §14).
              </p>
            )}
            {backups && backups.length > 0 && (
              <Table headers={['Fecha', 'Tipo', 'Estado', 'Tamaño', 'Ruta', 'Acción']}>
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
                        Verificar respaldo
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
          </CardBody>
        </Card>

        {verify.isError && (
          <Alert variant="error">No se pudo verificar el respaldo: {verify.error.message}</Alert>
        )}

        {result && (
          <Card>
            <CardBody>
              <h2 className="text-lg font-semibold text-slate-900">
                Resultado de la verificación: {VERDICT_LABELS[result.verdict]}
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
              <Alert variant="warning" title="Sin prueba de restauración">
                {result.restoreDisclaimer}
              </Alert>
            </CardBody>
          </Card>
        )}
      </div>
    </RequireRole>
  );
}
