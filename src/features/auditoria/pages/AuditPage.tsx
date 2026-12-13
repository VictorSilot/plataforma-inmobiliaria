import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards/RequireRole';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  Input,
  Select,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useAuditActors, useAuditEntries } from '../hooks';
import { AUDITED_TABLES, AUDIT_ACTION_LABELS, type AuditAction } from '../types';

const ACTION_OPTIONS: Array<{ value: AuditAction | ''; label: string }> = [
  { value: '', label: 'Todas as ações' },
  { value: 'insert', label: 'Criação' },
  { value: 'update', label: 'Edição' },
  { value: 'delete', label: 'Exclusão' },
  { value: 'login', label: 'Início de sessão' },
  { value: 'export', label: 'Exportação' },
  { value: 'view', label: 'Consulta' },
];

const TABLE_OPTIONS = [...AUDITED_TABLES, 'ai_assistant', 'companies', 'profiles', 'user_roles'];

export function AuditPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [actorId, setActorId] = useState('');
  const [tableName, setTableName] = useState('');
  const [action, setAction] = useState<AuditAction | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data: actors } = useAuditActors(companyId);
  const {
    data: entries,
    isLoading,
    isError,
    error,
  } = useAuditEntries(companyId, {
    actorId: actorId || undefined,
    tableName: tableName || undefined,
    action: action || undefined,
    from: from ? `${from}T00:00:00.000Z` : undefined,
    to: to ? `${to}T23:59:59.999Z` : undefined,
  });

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        Você ainda não tem empresa. Crie uma empresa para ver a auditoria.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Auditoria</h1>
          <p className="mt-1 text-sm text-slate-500">
            Quem fez o quê, quando e sobre qual registro. O registro é somente de inserção: nem
            mesmo um administrador pode editá-lo ou apagá-lo. Ele é escrito automaticamente pelo
            sistema a cada criação, edição ou exclusão de contatos, imóveis, contratos,
            aluguéis, pagamentos, liquidações, movimentações financeiras, avaliações e perícias.
          </p>
        </div>

        <Card>
          <CardBody>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Usuário</span>
                <Select value={actorId} onChange={(e) => setActorId(e.target.value)}>
                  <option value="">Todos</option>
                  {(actors ?? []).map((actor) => (
                    <option key={actor.id} value={actor.id}>
                      {actor.full_name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Tabela</span>
                <Select value={tableName} onChange={(e) => setTableName(e.target.value)}>
                  <option value="">Todas</option>
                  {TABLE_OPTIONS.map((table) => (
                    <option key={table} value={table}>
                      {table}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Ação</span>
                <Select
                  value={action}
                  onChange={(e) => setAction(e.target.value as AuditAction | '')}
                >
                  {ACTION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Desde</span>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Até</span>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            {isLoading && <p className="text-sm text-slate-500">Carregando registros…</p>}
            {isError && (
              <Alert variant="error">Não foi possível carregar os registros: {error.message}</Alert>
            )}
            {!isLoading && !isError && (!entries || entries.length === 0) && (
              <p className="text-sm text-slate-500">
                Ainda não há registros de auditoria para estes filtros.
              </p>
            )}
            {entries && entries.length > 0 && (
              <Table headers={['Data', 'Usuário', 'Ação', 'Tabela', 'Registro']}>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>{formatDateTime(entry.created_at)}</TableCell>
                    <TableCell>{entry.actor_name ?? 'Sistema / sem sessão'}</TableCell>
                    <TableCell>
                      <Badge>{AUDIT_ACTION_LABELS[entry.action]}</Badge>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{entry.table_name}</code>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs">{entry.record_id ?? '—'}</code>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
            {entries && entries.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                {entries.length} registro(s). O detalhe dos valores anterior e novo de cada
                alteração fica guardado no banco (old_data / new_data) e é consultado a partir do banco de
                dados.
              </p>
            )}
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
