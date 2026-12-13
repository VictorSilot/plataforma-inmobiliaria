import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  assignRole,
  listCompanyMembers,
  listCompanyRoles,
  removeRole,
  updateMemberStatus,
} from '../services/companies';
import { sendInviteEmail } from '../services/invitations';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { RequireRole } from '@/components/guards';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Modal,
  Table,
  TableCell,
  TableRow,
} from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { SYSTEM_ROLES } from '@/lib/roles';
import type { CompanyMember, Role } from '@/types/database';

const inviteSchema = z.object({
  email: z.string().email('Informe um e-mail válido.'),
});

type InviteForm = z.infer<typeof inviteSchema>;

const statusBadge: Record<
  CompanyMember['status'],
  { variant: 'success' | 'warning' | 'default'; label: string }
> = {
  active: { variant: 'success', label: 'Ativo' },
  invited: { variant: 'warning', label: 'Convidado' },
  suspended: { variant: 'warning', label: 'Suspenso' },
  inactive: { variant: 'default', label: 'Inativo' },
};

export function UsersPage() {
  const { company, companyId } = useCurrentCompany();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const membersQuery = useQuery({
    queryKey: ['company', companyId, 'members'],
    queryFn: () => listCompanyMembers(companyId as string),
    enabled: Boolean(companyId),
  });
  const rolesQuery = useQuery({
    queryKey: ['company', companyId, 'roles'],
    queryFn: () => listCompanyRoles(companyId as string),
    enabled: Boolean(companyId),
  });

  const members = membersQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const adminCount = members.filter((m) => m.roles.some((r) => r.name === 'administrador')).length;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['company', companyId] });
  }

  const roleMutation = useMutation({
    mutationFn: async (input: { member: CompanyMember; role: Role; assign: boolean }) => {
      if (!companyId || !user) throw new Error('Falta a sessão ou a empresa.');
      if (input.assign) {
        await assignRole(companyId, input.member.id, input.role.id, user.id);
      } else {
        await removeRole(companyId, input.member.id, input.role.id);
      }
    },
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const statusMutation = useMutation({
    mutationFn: async (input: { member: CompanyMember; status: 'active' | 'suspended' }) => {
      await updateMemberStatus(input.member.id, input.status);
    },
    onSuccess: refresh,
    onError: (error) => setMessage({ type: 'error', text: errorMessage(error) }),
  });

  const inviteForm = useForm<InviteForm>({ resolver: zodResolver(inviteSchema) });

  async function onInvite(values: InviteForm) {
    setMessage(null);
    try {
      await sendInviteEmail(values.email);
      setMessage({
        type: 'success',
        text: `Convite enviado para ${values.email}. Quando a pessoa entrar pelo link, ela entrará com o identificador da empresa e aparecerá nesta lista sem perfis; atribua-os aqui.`,
      });
      inviteForm.reset();
      setInviteOpen(false);
    } catch (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  }

  /** Não é possível remover o último administrador nem suspender a si mesmo. */
  function canRemoveRole(member: CompanyMember, role: Role): { ok: boolean; reason?: string } {
    if (
      role.name === 'administrador' &&
      adminCount <= 1 &&
      member.roles.some((r) => r.name === 'administrador')
    ) {
      return { ok: false, reason: 'É o último administrador da empresa.' };
    }
    if (member.id === user?.id && role.name === 'administrador') {
      return { ok: false, reason: 'Você não pode remover seu próprio perfil de administrador.' };
    }
    return { ok: true };
  }

  const isLoading = membersQuery.isLoading || rolesQuery.isLoading;

  return (
    <RequireRole roles={['admin']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Usuários e perfis</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {members.length} membro(s)
            </p>
          </div>
          <Button onClick={() => setInviteOpen(true)}>Convidar usuário</Button>
        </div>

        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}
        {membersQuery.isError && (
          <Alert variant="error">Não foi possível carregar os usuários da empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Membros da empresa"
            subtitle="Marque ou desmarque os perfis de cada membro. As alterações valem na próxima requisição dele."
          />
          <CardBody className="px-0 py-0">
            {isLoading ? (
              <p className="px-5 py-6 text-sm text-slate-500">Carregando…</p>
            ) : (
              <Table
                headers={['Usuário', 'Status', ...SYSTEM_ROLES.map((r) => r.label), 'Ações']}
                emptyMessage={members.length === 0 ? 'Ainda não há membros na empresa.' : undefined}
              >
                {members.map((member) => {
                  const badge = statusBadge[member.status];
                  return (
                    <TableRow key={member.id}>
                      <TableCell>
                        <p className="font-medium">{member.full_name}</p>
                        <p className="text-xs text-slate-500">{member.email}</p>
                        {member.job_title && (
                          <p className="text-xs text-slate-500">{member.job_title}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </TableCell>
                      {SYSTEM_ROLES.map((systemRole) => {
                        const role = roles.find((r) => r.name === systemRole.name);
                        const hasIt = member.roles.some((r) => r.name === systemRole.name);
                        if (!role) return <TableCell key={systemRole.key}>—</TableCell>;
                        const guard = hasIt ? canRemoveRole(member, role) : { ok: true };
                        return (
                          <TableCell key={systemRole.key}>
                            <input
                              type="checkbox"
                              checked={hasIt}
                              disabled={roleMutation.isPending || !guard.ok}
                              title={guard.ok ? undefined : guard.reason}
                              aria-label={`${systemRole.label} para ${member.full_name}`}
                              onChange={() => roleMutation.mutate({ member, role, assign: !hasIt })}
                              className="h-4 w-4 accent-emerald-700"
                            />
                          </TableCell>
                        );
                      })}
                      <TableCell>
                        {member.id !== user?.id && (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={statusMutation.isPending}
                            onClick={() =>
                              statusMutation.mutate({
                                member,
                                status: member.status === 'suspended' ? 'active' : 'suspended',
                              })
                            }
                          >
                            {member.status === 'suspended' ? 'Reativar' : 'Suspender'}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </Table>
            )}
          </CardBody>
        </Card>

        <Alert variant="info">
          Perfis do sistema: <strong>administrador</strong> gerencia usuários e a empresa;{' '}
          <strong>corretor</strong> gerencia suas captações; <strong>assistente</strong> apoia na
          agenda e nos registros; <strong>financeiro</strong> gerencia cobranças e pagamentos;{' '}
          <strong>perito</strong> realiza avaliações e perícias. Os perfis do sistema não podem ser
          renomeados nem excluídos; eles só são atribuídos ou removidos aqui.
        </Alert>
      </div>

      <Modal open={inviteOpen} title="Convidar usuário" onClose={() => setInviteOpen(false)}>
        <form onSubmit={inviteForm.handleSubmit(onInvite)} className="space-y-4" noValidate>
          <Field
            label="E-mail *"
            error={inviteForm.formState.errors.email?.message}
            hint="A pessoa convidada receberá um link de acesso por e-mail. Depois, ela deverá entrar com o identificador da empresa (em «Minha empresa») e você atribuirá os perfis dela aqui."
          >
            <Input
              type="email"
              autoComplete="email"
              placeholder="novo@email.com"
              {...inviteForm.register('email')}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={inviteForm.formState.isSubmitting}>
              Enviar convite
            </Button>
          </div>
        </form>
      </Modal>
    </RequireRole>
  );
}
