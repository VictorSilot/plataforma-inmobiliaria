import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Card, CardBody, Field, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useContacts } from '../hooks';
import { CONTACT_ROLE_LABELS } from '../types';

type ConsentFilter = 'all' | 'granted' | 'none';

/**
 * Tela de consentimentos LGPD.
 *
 * Lista os contatos com seu status de consentimento (registrado ou não),
 * data e origem. A revogação fica no histórico do contato (nota
 * com data e usuário); aqui é exibido o status atual. O texto de
 * consentimento é fornecido por Victor ou seu assessor: esta tela não redige
 * nenhum texto legal.
 */
export function ConsentsPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [filter, setFilter] = useState<ConsentFilter>('all');
  const { data: contacts, isLoading, isError, error } = useContacts(companyId, {});

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem uma empresa. Crie uma empresa para gerenciar os consentimentos.</Alert>;
  }

  const filtered = (contacts ?? []).filter((contact) => {
    if (filter === 'granted') return Boolean(contact.consent_lgpd_at);
    if (filter === 'none') return !contact.consent_lgpd_at;
    return true;
  });

  const grantedCount = (contacts ?? []).filter((c) => c.consent_lgpd_at).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Consentimentos LGPD</h1>
        <p className="mt-1 text-sm text-slate-500">
          Quem deu consentimento para contato/comunicação, quando e por qual meio. Sem
          consentimento registrado, não são enviadas mensagens de marketing ou ofertas.
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {(contacts ?? []).length} contatos · {grantedCount} com consentimento ·{' '}
          {(contacts ?? []).length - grantedCount} sem consentimento
        </p>
      </div>

      <Card>
        <CardBody>
          <Field label="Mostrar">
            <Select value={filter} onChange={(event) => setFilter(event.target.value as ConsentFilter)}>
              <option value="all">Todos os contatos</option>
              <option value="granted">Com consentimento</option>
              <option value="none">Sem consentimento</option>
            </Select>
          </Field>
        </CardBody>
      </Card>

      {isError && <Alert variant="error">{error instanceof Error ? error.message : 'Não foi possível carregar os consentimentos.'}</Alert>}

      <Card>
        <CardBody className="p-0 sm:p-0">
          {isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Carregando consentimentos…</p>
          ) : (
            <Table
              headers={['Cliente', 'Perfis', 'Consentimento', 'Data', 'Origem', '']}
              emptyMessage={filtered.length === 0 ? 'Nenhum contato com este filtro.' : undefined}
            >
              {filtered.map((contact) => (
                <TableRow key={contact.id}>
                  <TableCell>
                    <Link to={`/clientes/${contact.id}`} className="font-medium text-emerald-800 hover:underline">
                      {contact.full_name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {contact.roles.map((role) => (
                        <Badge key={role} variant="info">
                          {CONTACT_ROLE_LABELS[role]}
                        </Badge>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell>
                    {contact.consent_lgpd_at ? (
                      <Badge variant="success">Registrado</Badge>
                    ) : (
                      <Badge variant="warning">Sem consentimento</Badge>
                    )}
                  </TableCell>
                  <TableCell>{formatDateTime(contact.consent_lgpd_at)}</TableCell>
                  <TableCell>{contact.consent_lgpd_source ?? '—'}</TableCell>
                  <TableCell>
                    <Link to={`/clientes/${contact.id}`} className="text-sm text-emerald-700 hover:underline">
                      Ver ficha
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
