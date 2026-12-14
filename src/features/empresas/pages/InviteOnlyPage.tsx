import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { redeemCompanyInvite } from '../services/invitations';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const joinCompanySchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(8, 'Informe o código de convite que o administrador enviou.'),
});

type JoinCompanyForm = z.infer<typeof joinCompanySchema>;

/**
 * Usuário autenticado ainda sem empresa (Complemento §28).
 *
 * A plataforma é de UMA só imobiliária (Mariel López – Corretora de
 * Imóveis): não existe cadastro de novas empresas nem registro
 * empresarial. O único caminho de entrada é o código de convite único
 * gerado pelo administrador (migração 017). Sem perfil, o restante da
 * aplicação fica inacessível (RequireAuth redireciona para cá).
 */
export function InviteOnlyPage() {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const [error, setError] = useState<string | null>(null);

  const joinForm = useForm<JoinCompanyForm>({ resolver: zodResolver(joinCompanySchema) });

  async function onJoin(values: JoinCompanyForm) {
    setError(null);
    try {
      await redeemCompanyInvite(values.inviteCode);
      // Para o painel de administração ('/' é o site público).
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="mb-1 text-2xl font-bold text-slate-900">Acesso somente por convite</h1>
      <p className="mb-6 text-slate-600">
        Olá{user?.user_metadata?.full_name ? `, ${String(user.user_metadata.full_name)}` : ''}.
        Esta plataforma é da Mariel López – Corretora de Imóveis e o acesso é somente por convite
        do administrador. Não é possível criar uma nova empresa aqui.
      </p>

      {error && (
        <Alert variant="error" title="Não foi possível entrar com o convite" className="mb-4">
          {error}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Entrar com código de convite"
          subtitle="O administrador gerou um código de convite único para você, já com seu perfil definido. Se ainda não recebeu um código, peça um ao administrador."
        />
        <CardBody>
          <form onSubmit={joinForm.handleSubmit(onJoin)} className="space-y-4" noValidate>
            <Field
              label="Código de convite *"
              error={joinForm.formState.errors.inviteCode?.message}
              hint="Formato XXXX-XXXX-XXXX. O código é único, de uso único e tem vencimento."
            >
              <Input
                placeholder="XXXX-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                {...joinForm.register('inviteCode')}
              />
            </Field>
            <Alert variant="info">
              Ao resgatar o código, seu perfil é criado na empresa já com o perfil que o
              administrador definiu no convite.
            </Alert>
            <Button type="submit" loading={joinForm.formState.isSubmitting} className="w-full">
              Entrar na empresa
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
