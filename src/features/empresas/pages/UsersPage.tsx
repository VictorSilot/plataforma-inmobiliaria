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
  email: z.string().email('Introduce un correo válido.'),
});

type InviteForm = z.infer<typeof inviteSchema>;

const statusBadge: Record<
  CompanyMember['status'],
  { variant: 'success' | 'warning' | 'default'; label: string }
> = {
  active: { variant: 'success', label: 'Activo' },
  invited: { variant: 'warning', label: 'Invitado' },
  suspended: { variant: 'warning', label: 'Suspendido' },
  inactive: { variant: 'default', label: 'Inactivo' },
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
      if (!companyId || !user) throw new Error('Falta la sesión o la empresa.');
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
        text: `Invitación enviada a ${values.email}. Cuando entre con el enlace, se unirá con el identificador de la empresa y aparecerá en esta lista sin roles; asígnaselos aquí.`,
      });
      inviteForm.reset();
      setInviteOpen(false);
    } catch (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  }

  /** No se puede quitar el último administrador ni suspender a uno mismo. */
  function canRemoveRole(member: CompanyMember, role: Role): { ok: boolean; reason?: string } {
    if (
      role.name === 'administrador' &&
      adminCount <= 1 &&
      member.roles.some((r) => r.name === 'administrador')
    ) {
      return { ok: false, reason: 'Es el último administrador de la empresa.' };
    }
    if (member.id === user?.id && role.name === 'administrador') {
      return { ok: false, reason: 'No puedes quitarte tu propio rol de administrador.' };
    }
    return { ok: true };
  }

  const isLoading = membersQuery.isLoading || rolesQuery.isLoading;

  return (
    <RequireRole roles={['admin']}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Usuarios y roles</h1>
            <p className="text-slate-600">
              {company?.trade_name ?? company?.legal_name ?? ''} · {members.length} miembro(s)
            </p>
          </div>
          <Button onClick={() => setInviteOpen(true)}>Invitar usuario</Button>
        </div>

        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}
        {membersQuery.isError && (
          <Alert variant="error">No se pudieron cargar los usuarios de la empresa.</Alert>
        )}

        <Card>
          <CardHeader
            title="Miembros de la empresa"
            subtitle="Marca o desmarca los roles de cada miembro. Los cambios aplican en su siguiente petición."
          />
          <CardBody className="px-0 py-0">
            {isLoading ? (
              <p className="px-5 py-6 text-sm text-slate-500">Cargando…</p>
            ) : (
              <Table
                headers={['Usuario', 'Estado', ...SYSTEM_ROLES.map((r) => r.label), 'Acciones']}
                emptyMessage={
                  members.length === 0 ? 'Todavía no hay miembros en la empresa.' : undefined
                }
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
                            {member.status === 'suspended' ? 'Reactivar' : 'Suspender'}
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
          Roles del sistema: <strong>administrador</strong> gestiona usuarios y la empresa;{' '}
          <strong>corredor</strong> gestiona sus captaciones; <strong>asistente</strong> apoya en
          agenda y registros; <strong>financiero</strong> gestiona cobros y pagos;{' '}
          <strong>perito</strong> realiza avalúos y pericias. Los roles del sistema no se pueden
          renombrar ni borrar; solo se asignan o se quitan aquí.
        </Alert>
      </div>

      <Modal open={inviteOpen} title="Invitar usuario" onClose={() => setInviteOpen(false)}>
        <form onSubmit={inviteForm.handleSubmit(onInvite)} className="space-y-4" noValidate>
          <Field
            label="Correo electrónico *"
            error={inviteForm.formState.errors.email?.message}
            hint="El invitado recibirá un enlace de acceso por correo. Después deberá unirse con el identificador de la empresa (en «Mi empresa») y tú le asignarás sus roles aquí."
          >
            <Input
              type="email"
              autoComplete="email"
              placeholder="nuevo@correo.com"
              {...inviteForm.register('email')}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={inviteForm.formState.isSubmitting}>
              Enviar invitación
            </Button>
          </div>
        </form>
      </Modal>
    </RequireRole>
  );
}
