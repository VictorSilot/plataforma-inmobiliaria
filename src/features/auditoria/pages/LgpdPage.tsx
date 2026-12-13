import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards/RequireRole';
import { Alert, Button, Card, CardBody, Input, Table, TableCell, TableRow } from '@/components/ui';
import { listContacts } from '@/features/clientes/services/contacts';
import { useAnonymizeContact, useExportContactData } from '../hooks';
import { EXPORT_SCOPE_NOTE } from '../services/lgpd';

/**
 * Ferramentas LGPD (Etapa 15): exportar os dados pessoais de um
 * contato (direito de acesso / portabilidade) e anonimizá-lo (direito
 * de anonimização / exclusão).
 *
 * A anonimização pede confirmação em dois passos e verifica o
 * resultado relendo o contato. Os registros vinculados
 * (contratos, visitas, aluguéis) se mantêm para a rastreabilidade
 * do negócio; os arquivos já enviados ao Storage não são apagados daqui
 * (o administrador faz isso em Supabase, ver relatório Etapa 3).
 */
export function LgpdPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [confirmAnonymize, setConfirmAnonymize] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const contactsQuery = useQuery({
    queryKey: ['lgpd-contactos', companyId, search],
    queryFn: () => listContacts(companyId as string, { search: search || undefined }),
    enabled: Boolean(companyId),
  });

  const exportMutation = useExportContactData(companyId);
  const anonymizeMutation = useAnonymizeContact(companyId);

  const selected = (contactsQuery.data ?? []).find((c) => c.id === selectedId) ?? null;

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return (
      <Alert variant="warning">
        Você ainda não tem empresa. Crie uma empresa para usar as ferramentas LGPD.
      </Alert>
    );
  }

  return (
    <RequireRole roles={['admin', 'financial']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ferramentas LGPD</h1>
          <p className="mt-1 text-sm text-slate-500">
            Atender os direitos do titular dos dados (Lei Geral de Proteção de Dados, Lei nº
            13.709/2018): exportar seus dados pessoais em JSON e anonimizá-los quando couber.
            A exportação fica registrada em auditoria quando o sistema permite.
          </p>
        </div>

        <Card>
          <CardBody>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">
                Buscar contato por nome, e-mail ou documento
              </span>
              <Input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSelectedId('');
                  setConfirmAnonymize(false);
                  setExportNotice(null);
                }}
                placeholder="Nome, e-mail ou CPF…"
              />
            </label>

            {contactsQuery.isLoading && <p className="mt-3 text-sm text-slate-500">Buscando…</p>}
            {contactsQuery.data && contactsQuery.data.length > 0 && (
              <Table headers={['Contato', 'Status', 'E-mail', 'Ação']}>
                {contactsQuery.data.map((contact) => (
                  <TableRow key={contact.id}>
                    <TableCell>{contact.full_name}</TableCell>
                    <TableCell>{contact.status}</TableCell>
                    <TableCell>{contact.email ?? '—'}</TableCell>
                    <TableCell>
                      <Button
                        variant={selectedId === contact.id ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => {
                          setSelectedId(contact.id);
                          setConfirmAnonymize(false);
                          setExportNotice(null);
                        }}
                      >
                        {selectedId === contact.id ? 'Selecionado' : 'Selecionar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
            {contactsQuery.data && contactsQuery.data.length === 0 && search.trim() !== '' && (
              <p className="mt-3 text-sm text-slate-500">
                Nenhum contato foi encontrado com essa busca.
              </p>
            )}
          </CardBody>
        </Card>

        {selected && (
          <Card>
            <CardBody>
              <h2 className="text-lg font-semibold text-slate-900">{selected.full_name}</h2>
              <p className="mt-1 text-sm text-slate-500">{EXPORT_SCOPE_NOTE}</p>

              <div className="mt-4 flex flex-wrap gap-3">
                <Button
                  loading={exportMutation.isPending}
                  disabled={exportMutation.isPending || anonymizeMutation.isPending}
                  onClick={() => {
                    setExportNotice(null);
                    exportMutation.mutate(selected.id, {
                      onSuccess: ({ auditLogged }) => {
                        setExportNotice(
                          auditLogged
                            ? 'Dados exportados e download iniciado. A exportação ficou registrada em auditoria.'
                            : 'Dados exportados e download iniciado. A exportação NÃO ficou registrada em auditoria: em um projeto Supabase real o frontend não pode escrever em audit_log (somente service_role); o registro durável depende da Edge Function. Ver docs/operacion.md.',
                        );
                      },
                    });
                  }}
                >
                  Exportar dados pessoais (JSON)
                </Button>

                {!confirmAnonymize ? (
                  <Button
                    variant="danger"
                    disabled={exportMutation.isPending || anonymizeMutation.isPending}
                    onClick={() => setConfirmAnonymize(true)}
                  >
                    Anonimizar contato…
                  </Button>
                ) : (
                  <span className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-medium text-red-700">
                      Tem certeza? Serão mascarados o nome, os documentos, o e-mail, os telefones e
                      o endereço de {selected.full_name}. Não é possível desfazer.
                    </span>
                    <Button
                      variant="danger"
                      loading={anonymizeMutation.isPending}
                      disabled={anonymizeMutation.isPending}
                      onClick={() => {
                        anonymizeMutation.mutate(selected.id, {
                          onSuccess: () => {
                            setConfirmAnonymize(false);
                            setSelectedId('');
                          },
                        });
                      }}
                    >
                      Sim, anonimizar
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmAnonymize(false)}>
                      Cancelar
                    </Button>
                  </span>
                )}
              </div>

              {exportNotice && (
                <Alert variant="info" title="Exportação">
                  {exportNotice}
                </Alert>
              )}
              {exportMutation.isError && (
                <Alert variant="error">
                  Não foi possível exportar os dados: {exportMutation.error.message}
                </Alert>
              )}
              {anonymizeMutation.isError && (
                <Alert variant="error">
                  Não foi possível anonimizar o contato: {anonymizeMutation.error.message}
                </Alert>
              )}
              {anonymizeMutation.isSuccess && (
                <Alert variant="success" title="Contato anonimizado">
                  Os dados pessoais ficaram mascarados e o contato, arquivado. A
                  anonimização foi verificada relendo o contato. Os registros vinculados são
                  mantidos; os arquivos no Storage devem ser excluídos pelo administrador no Supabase.
                </Alert>
              )}
            </CardBody>
          </Card>
        )}
      </div>
    </RequireRole>
  );
}
