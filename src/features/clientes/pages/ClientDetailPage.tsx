import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { PreAnaliseClienteSection } from '@/features/formularios/components/PreAnaliseClienteSection';
import { ContractsSection } from '@/features/contratos/components/ContractsSection';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Modal, Select } from '@/components/ui';
import { errorMessage, formatDate, formatDateTime } from '@/lib/utils';
import {
  useAnonymizeContact,
  useContact,
  useContactDocuments,
  useContactTasks,
  useDeleteDocument,
  useDeleteTask,
  useInteractions,
  useSetContactStatus,
  useUpdateContact,
  useUpdateTaskStatus,
} from '../hooks';
import { getDocumentDownloadUrl } from '../services/documents';
import {
  ALL_CONTACT_ROLES,
  CONTACT_ORIGIN_LABELS,
  CONTACT_ROLE_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_TYPE_LABELS,
  DOCUMENT_TYPE_LABELS,
  INTERACTION_TYPE_LABELS,
  MARITAL_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
} from '../types';
import type { ContactStatus, TaskStatus } from '../types';
import { ConsentSection } from '../components/ConsentSection';
import { DocumentUploadForm } from '../components/DocumentUploadForm';
import { InteractionForm } from '../components/InteractionForm';
import { TaskForm } from '../components/TaskForm';

const STATUS_BADGE_VARIANT: Record<ContactStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  active: 'success',
  prospect: 'info',
  inactive: 'default',
  archived: 'default',
  blocked: 'danger',
};

const TASK_STATUS_BADGE_VARIANT: Record<TaskStatus, 'success' | 'warning' | 'default' | 'danger' | 'info'> = {
  pending: 'warning',
  in_progress: 'info',
  done: 'success',
  cancelled: 'default',
  overdue: 'danger',
};

function formatFileSize(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { user } = useCurrentUser();
  const { data: contact, isLoading: contactLoading } = useContact(companyId, id);
  const { data: interactions, isLoading: interactionsLoading } = useInteractions(companyId, id);
  const { data: tasks } = useContactTasks(companyId, id);
  const { data: documents } = useContactDocuments(companyId, id);

  const updateContactMutation = useUpdateContact(companyId ?? '', id ?? '');
  const setStatusMutation = useSetContactStatus(companyId ?? '', id ?? '');
  const anonymizeMutation = useAnonymizeContact(companyId ?? '', id ?? '');
  const updateTaskMutation = useUpdateTaskStatus(companyId ?? '');
  const deleteTaskMutation = useDeleteTask(companyId ?? '');
  const deleteDocumentMutation = useDeleteDocument(companyId ?? '');

  const [confirmAnonymize, setConfirmAnonymize] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [rolesError, setRolesError] = useState<string | null>(null);

  if (companyLoading || contactLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem uma empresa.</Alert>;
  }
  if (!contact) {
    return <Alert variant="error">Cliente não encontrado ou não pertence à sua empresa.</Alert>;
  }

  const contactRoles = (contact.contact_profiles ?? []).map((p) => p.role);
  const addressParts = [
    contact.address_street,
    contact.address_number,
    contact.address_complement,
    contact.address_neighborhood,
    contact.address_city,
    contact.address_state,
    contact.address_zip_code,
  ].filter(Boolean);

  const toggleRole = async (role: (typeof ALL_CONTACT_ROLES)[number], checked: boolean) => {
    setRolesError(null);
    const nextRoles = checked
      ? [...contactRoles, role]
      : contactRoles.filter((r) => r !== role);
    try {
      await updateContactMutation.mutateAsync({ roles: nextRoles });
    } catch (error) {
      setRolesError(errorMessage(error));
    }
  };

  const onAnonymize = async () => {
    try {
      await anonymizeMutation.mutateAsync();
      setConfirmAnonymize(false);
    } catch {
      // O erro fica visível no Alert da ficha.
    }
  };

  const onDownload = async (storagePath: string) => {
    setDownloadError(null);
    try {
      const url = await getDocumentDownloadUrl(storagePath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setDownloadError(errorMessage(error));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/clientes" className="text-sm text-emerald-700 hover:underline">
            ← Voltar para clientes
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{contact.full_name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={STATUS_BADGE_VARIANT[contact.status]}>
              {CONTACT_STATUS_LABELS[contact.status]}
            </Badge>
            <span className="text-slate-500">{CONTACT_TYPE_LABELS[contact.type]}</span>
            {contact.origin && (
              <span className="text-slate-500">· Origem: {CONTACT_ORIGIN_LABELS[contact.origin]}</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/clientes/${contact.id}/editar`}>
            <Button variant="secondary">Editar</Button>
          </Link>
          <Button
            variant="danger"
            onClick={() => setConfirmAnonymize(true)}
            disabled={contact.status === 'archived' && contact.full_name === 'Cliente anonimizado'}
          >
            Anonimizar (LGPD)
          </Button>
        </div>
      </div>

      {anonymizeMutation.error && (
        <Alert variant="error">{errorMessage(anonymizeMutation.error)}</Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Dados do cliente */}
        <Card>
          <CardHeader title="Dados do cliente" />
          <CardBody>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Tipo</dt>
                <dd className="text-right text-slate-900">{CONTACT_TYPE_LABELS[contact.type]}</dd>
              </div>
              {contact.cpf && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">CPF</dt>
                  <dd className="text-right text-slate-900">{contact.cpf}</dd>
                </div>
              )}
              {contact.cnpj && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">CNPJ</dt>
                  <dd className="text-right text-slate-900">{contact.cnpj}</dd>
                </div>
              )}
              {contact.rg && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">RG</dt>
                  <dd className="text-right text-slate-900">{contact.rg}</dd>
                </div>
              )}
              {contact.birth_date && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Nascimento</dt>
                  <dd className="text-right text-slate-900">{formatDate(contact.birth_date)}</dd>
                </div>
              )}
              {contact.marital_status && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Estado civil</dt>
                  <dd className="text-right text-slate-900">{MARITAL_STATUS_LABELS[contact.marital_status]}</dd>
                </div>
              )}
              {contact.profession && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Profissão</dt>
                  <dd className="text-right text-slate-900">{contact.profession}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Telefone</dt>
                <dd className="text-right text-slate-900">{contact.phone ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">WhatsApp</dt>
                <dd className="text-right text-slate-900">{contact.whatsapp ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">E-mail</dt>
                <dd className="text-right text-slate-900">{contact.email ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Endereço</dt>
                <dd className="text-right text-slate-900">{addressParts.join(', ') || '—'}</dd>
              </div>
              {contact.notes && (
                <div className="pt-2">
                  <dt className="text-slate-500">Observações</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-slate-900">{contact.notes}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 border-t border-slate-200 pt-4">
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="contact-status">
                Alterar status
              </label>
              <Select
                id="contact-status"
                value={contact.status}
                onChange={(event) =>
                  setStatusMutation.mutate(event.target.value as ContactStatus)
                }
              >
                {(Object.keys(CONTACT_STATUS_LABELS) as ContactStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {CONTACT_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </div>
          </CardBody>
        </Card>

        {/* Perfis + consentimento */}
        <div className="space-y-6">
          <Card>
            <CardHeader title="Perfis" subtitle="Um contato pode ter vários perfis ao mesmo tempo." />
            <CardBody>
              {rolesError && <Alert variant="error">{rolesError}</Alert>}
              <div className="flex flex-wrap gap-2">
                {ALL_CONTACT_ROLES.map((role) => (
                  <label
                    key={role}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-700 has-checked:border-emerald-600 has-checked:bg-emerald-50 has-checked:text-emerald-800"
                  >
                    <input
                      type="checkbox"
                      checked={contactRoles.includes(role)}
                      onChange={(event) => void toggleRole(role, event.target.checked)}
                      className="accent-emerald-700"
                    />
                    {CONTACT_ROLE_LABELS[role]}
                  </label>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Consentimento LGPD" subtitle="Registro e revogação do consentimento para contato/comunicação." />
            <CardBody>
              <ConsentSection companyId={companyId} contact={contact} />
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Histórico de interações */}
      <Card>
        <CardHeader
          title="Histórico de interações"
          subtitle="Ligações, mensagens e reuniões em ordem cronológica, com o próximo contato agendado."
        />
        <CardBody className="space-y-6">
          <InteractionForm companyId={companyId} contactId={contact.id} />
          {interactionsLoading ? (
            <p className="text-sm text-slate-500">Carregando histórico…</p>
          ) : (interactions ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">Ainda não há interações registradas com este cliente.</p>
          ) : (
            <ul className="space-y-4">
              {(interactions ?? []).map((interaction) => (
                <li key={interaction.id} className="border-t border-slate-100 pt-4 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="info">{INTERACTION_TYPE_LABELS[interaction.type]}</Badge>
                    {interaction.subject && (
                      <span className="font-medium text-slate-900">{interaction.subject}</span>
                    )}
                    <span className="text-slate-500">{formatDateTime(interaction.occurred_at)}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{interaction.notes}</p>
                  {interaction.next_contact_at && (
                    <p className="mt-1 text-xs text-amber-800">
                      Próximo contato: {formatDateTime(interaction.next_contact_at)}
                      {interaction.next_contact_reason ? ` — ${interaction.next_contact_reason}` : ''}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* Tarefas de acompanhamento */}
      <Card>
        <CardHeader title="Tarefas de acompanhamento" subtitle="Acompanhamento pendente e concluído deste cliente." />
        <CardBody className="space-y-6">
          <TaskForm companyId={companyId} contactId={contact.id} />
          {(tasks ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">Não há tarefas para este cliente.</p>
          ) : (
            <ul className="space-y-3">
              {(tasks ?? []).map((task) => (
                <li key={task.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{task.title}</p>
                    {task.description && (
                      <p className="mt-0.5 text-sm text-slate-600">{task.description}</p>
                    )}
                    <p className="mt-1 flex flex-wrap gap-2 text-xs">
                      <Badge variant={TASK_STATUS_BADGE_VARIANT[task.status]}>
                        {TASK_STATUS_LABELS[task.status]}
                      </Badge>
                      <span className="text-slate-500">Prioridade: {TASK_PRIORITY_LABELS[task.priority]}</span>
                      {task.due_at && <span className="text-slate-500">Vence: {formatDateTime(task.due_at)}</span>}
                      {task.completed_at && (
                        <span className="text-slate-500">Concluída: {formatDateTime(task.completed_at)}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {task.status !== 'done' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={updateTaskMutation.isPending}
                        onClick={() => updateTaskMutation.mutate({ taskId: task.id, status: 'done' })}
                      >
                        Concluir
                      </Button>
                    )}
                    {task.status === 'done' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={updateTaskMutation.isPending}
                        onClick={() => updateTaskMutation.mutate({ taskId: task.id, status: 'pending' })}
                      >
                        Reabrir
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={deleteTaskMutation.isPending}
                      onClick={() => deleteTaskMutation.mutate(task.id)}
                    >
                      Excluir
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* Documentos */}
      <Card>
        <CardHeader title="Documentos" subtitle="Documentos anexados do cliente (RG, CPF, comprovantes…). São salvos no Supabase Storage." />
        <CardBody className="space-y-6">
          <DocumentUploadForm companyId={companyId} contactId={contact.id} />
          {downloadError && <Alert variant="error">{downloadError}</Alert>}
          {(documents ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">Não há documentos anexados.</p>
          ) : (
            <ul className="space-y-3">
              {(documents ?? []).map((document) => (
                <li key={document.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{document.file_name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {DOCUMENT_TYPE_LABELS[document.document_type as keyof typeof DOCUMENT_TYPE_LABELS] ?? document.document_type}
                      {' · '}
                      {formatFileSize(document.file_size_bytes)}
                      {' · '}
                      {formatDate(document.created_at)}
                      {document.verified_at ? ` · Verificado em ${formatDate(document.verified_at)}` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => void onDownload(document.storage_path)}>
                      Baixar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={deleteDocumentMutation.isPending}
                      onClick={() =>
                        deleteDocumentMutation.mutate({
                          documentId: document.id,
                          storagePath: document.storage_path,
                        })
                      }
                    >
                      Excluir
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <ContractsSection
        companyId={companyId}
        filters={{ contactId: contact.id }}
        newContractQuery={`cliente=${contact.id}`}
      />

      <PreAnaliseClienteSection
        companyId={companyId}
        userId={user?.id ?? null}
        contact={{ id: contact.id, full_name: contact.full_name, email: contact.email, whatsapp: contact.whatsapp }}
      />

      <Modal
        open={confirmAnonymize}
        title="Anonimizar cliente (LGPD)"
        onClose={() => setConfirmAnonymize(false)}
      >
        <p className="text-sm text-slate-700">
          Os dados pessoais de {contact.full_name} serão mascarados (nome, CPF/CNPJ, RG, e-mail,
          telefones, endereço, data de nascimento e observações) e o contato ficará arquivado. Os
          registros vinculados (perfis, interações, tarefas e documentos) são mantidos para não
          quebrar a rastreabilidade do negócio. Esta ação não pode ser desfeita.
        </p>
        <p className="mt-2 text-sm text-slate-700">
          Os arquivos enviados ao Storage não são apagados com esta ação: a exclusão é feita por um
          administrador no Supabase.
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" size="sm" loading={anonymizeMutation.isPending} onClick={onAnonymize}>
            Anonimizar cliente
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirmAnonymize(false)}>
            Cancelar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
