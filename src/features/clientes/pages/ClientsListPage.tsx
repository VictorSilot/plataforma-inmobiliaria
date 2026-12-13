import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Badge, Button, Card, CardBody, Field, Input, Select, Table, TableCell, TableRow } from '@/components/ui';
import { useContacts } from '../hooks';
import type { ContactFilters } from '../services/contacts';
import {
  ALL_CONTACT_ROLES,
  CONTACT_ORIGIN_LABELS,
  CONTACT_ROLE_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_TYPE_LABELS,
} from '../types';
import type { ContactOrigin, ContactRole, ContactStatus, ContactType } from '../types';

const STATUS_BADGE_VARIANT: Record<ContactStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  active: 'success',
  prospect: 'info',
  inactive: 'default',
  archived: 'default',
  blocked: 'danger',
};

export function ClientsListPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<ContactFilters>({});

  const { data: contacts, isLoading, isError, error } = useContacts(companyId, filters);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem uma empresa. Crie uma empresa para gerenciar seus clientes.</Alert>;
  }

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchInput }));
  };

  const setFilter = <K extends keyof ContactFilters>(key: K, value: ContactFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clientes</h1>
          <p className="mt-1 text-sm text-slate-500">
            Proprietários, compradores, vendedores, inquilinos e demais contatos da empresa.
          </p>
        </div>
        <Link to="/clientes/nuevo">
          <Button>Novo cliente</Button>
        </Link>
      </div>

      <Card>
        <CardBody className="space-y-4">
          <form onSubmit={applySearch} className="flex flex-wrap gap-2">
            <div className="min-w-52 flex-1">
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por nome, e-mail, CPF/CNPJ ou telefone…"
                aria-label="Buscar clientes"
              />
            </div>
            <Button type="submit" variant="secondary">
              Buscar
            </Button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Status">
              <Select
                value={filters.status ?? ''}
                onChange={(event) => setFilter('status', (event.target.value || '') as ContactStatus | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(CONTACT_STATUS_LABELS) as ContactStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {CONTACT_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Perfil">
              <Select
                value={filters.role ?? ''}
                onChange={(event) => setFilter('role', (event.target.value || '') as ContactRole | '')}
              >
                <option value="">Todos</option>
                {ALL_CONTACT_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {CONTACT_ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Origem">
              <Select
                value={filters.origin ?? ''}
                onChange={(event) => setFilter('origin', (event.target.value || '') as ContactOrigin | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(CONTACT_ORIGIN_LABELS) as ContactOrigin[]).map((origin) => (
                  <option key={origin} value={origin}>
                    {CONTACT_ORIGIN_LABELS[origin]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tipo">
              <Select
                value={filters.type ?? ''}
                onChange={(event) => setFilter('type', (event.target.value || '') as ContactType | '')}
              >
                <option value="">Todos</option>
                {(Object.keys(CONTACT_TYPE_LABELS) as ContactType[]).map((type) => (
                  <option key={type} value={type}>
                    {CONTACT_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </CardBody>
      </Card>

      {isError && <Alert variant="error">{error instanceof Error ? error.message : 'Não foi possível carregar os clientes.'}</Alert>}

      <Card>
        <CardBody className="p-0 sm:p-0">
          {isLoading ? (
            <p className="px-5 py-6 text-sm text-slate-500">Carregando clientes…</p>
          ) : (
            <Table
              headers={['Cliente', 'Perfis', 'Contato', 'Status', '']}
              emptyMessage={
                contacts?.length === 0
                  ? 'Não há clientes com estes filtros. Crie o primeiro com «Novo cliente».'
                  : undefined
              }
            >
              {(contacts ?? []).map((contact) => (
                <TableRow key={contact.id}>
                  <TableCell>
                    <Link to={`/clientes/${contact.id}`} className="font-medium text-emerald-800 hover:underline">
                      {contact.full_name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {CONTACT_TYPE_LABELS[contact.type]}
                      {contact.cpf ? ` · CPF ${contact.cpf}` : ''}
                      {contact.cnpj ? ` · CNPJ ${contact.cnpj}` : ''}
                    </p>
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {contact.roles.length === 0 ? (
                        <span className="text-xs text-slate-400">Sem perfil</span>
                      ) : (
                        contact.roles.map((role) => (
                          <Badge key={role} variant="info">
                            {CONTACT_ROLE_LABELS[role]}
                          </Badge>
                        ))
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{contact.phone ?? contact.whatsapp ?? '—'}</p>
                    <p className="text-xs text-slate-500">{contact.email ?? ''}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[contact.status]}>
                      {CONTACT_STATUS_LABELS[contact.status]}
                    </Badge>
                  </TableCell>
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
