import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Card, CardBody, Field, Select, Table, TableCell, TableRow } from '@/components/ui';
import { formatDateTime } from '@/lib/utils';
import { useContacts } from '../hooks';
import { CONTACT_ROLE_LABELS } from '../types';

type ConsentFilter = 'all' | 'granted' | 'none';

/**
 * Vista de consentimientos LGPD.
 *
 * Lista los contactos con su estado de consentimiento (registrado o no),
 * fecha y origen. La revocación queda en el historial del contacto (nota
 * con fecha y usuario); aquí se muestra el estado actual. El texto de
 * consentimiento lo aporta Victor o su asesor: esta vista no redacta
 * ningún texto legal.
 */
export function ConsentsPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [filter, setFilter] = useState<ConsentFilter>('all');
  const { data: contacts, isLoading, isError, error } = useContacts(companyId, {});

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para gestionar los consentimientos.</Alert>;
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
        <h1 className="text-2xl font-bold text-slate-900">Consentimientos LGPD</h1>
        <p className="mt-1 text-sm text-slate-500">
          Quién dio su consentimiento para contacto/comunicación, cuándo y por qué medio. Sin
          consentimiento registrado no se envían mensajes de marketing u ofertas.
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {(contacts ?? []).length} contactos · {grantedCount} con consentimiento ·{' '}
          {(contacts ?? []).length - grantedCount} sin consentimiento
        </p>
      </div>

      <Card>
        <CardBody>
          <Field label="Mostrar">
            <Select value={filter} onChange={(event) => setFilter(event.target.value as ConsentFilter)}>
              <option value="all">Todos los contactos</option>
              <option value="granted">Con consentimiento</option>
              <option value="none">Sin consentimiento</option>
            </Select>
          </Field>
        </CardBody>
      </Card>

      {isError && <Alert variant="error">{error instanceof Error ? error.message : 'No se pudieron cargar los consentimientos.'}</Alert>}

      <Card>
        <CardBody className="p-0 sm:p-0">
          {isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Cargando consentimientos…</p>
          ) : (
            <Table
              headers={['Cliente', 'Papeles', 'Consentimiento', 'Fecha', 'Origen', '']}
              emptyMessage={filtered.length === 0 ? 'Ningún contacto con este filtro.' : undefined}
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
                      <Badge variant="warning">Sin consentimiento</Badge>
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
