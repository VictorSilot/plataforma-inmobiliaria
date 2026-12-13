import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createCompanyWithAdminProfile } from '../services/companies';
import { redeemCompanyInvite } from '../services/invitations';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const createCompanySchema = z.object({
  legalName: z.string().min(2, 'Informe a razão social.'),
  tradeName: z.string().optional(),
  cnpj: z.string().optional(),
  email: z.string().email('Informe um e-mail válido.'),
  phone: z.string().optional(),
  addressCity: z.string().optional(),
  addressState: z.string().max(2, 'Use a sigla do estado (ex.: MS).').optional(),
  creciJuridico: z.string().optional(),
});

const joinCompanySchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(8, 'Informe o código de convite que o administrador enviou.'),
});

type CreateCompanyForm = z.infer<typeof createCompanySchema>;
type JoinCompanyForm = z.infer<typeof joinCompanySchema>;

/**
 * Cadastro inicial após o registro: o usuário cria sua empresa (e se
 * torna seu administrador) ou entra em uma empresa com convite.
 * Sem perfil, não é possível acessar o restante da aplicação (RequireAuth).
 */
export function CompanyOnboardingPage() {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [error, setError] = useState<string | null>(null);

  const createForm = useForm<CreateCompanyForm>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: { addressCity: 'Campo Grande', addressState: 'MS' },
  });
  const joinForm = useForm<JoinCompanyForm>({ resolver: zodResolver(joinCompanySchema) });

  async function onCreate(values: CreateCompanyForm) {
    setError(null);
    try {
      await createCompanyWithAdminProfile({
        legalName: values.legalName,
        tradeName: values.tradeName,
        cnpj: values.cnpj,
        email: values.email,
        phone: values.phone,
        addressCity: values.addressCity,
        addressState: values.addressState,
        creciJuridico: values.creciJuridico,
      });
      // Para o painel de administração (Etapa 17: '/' é o site público).
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function onJoin(values: JoinCompanyForm) {
    setError(null);
    try {
      await redeemCompanyInvite(values.inviteCode);
      // Para o painel de administração (Etapa 17: '/' é o site público).
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="mb-1 text-2xl font-bold text-slate-900">Bem-vindo à plataforma</h1>
      <p className="mb-6 text-slate-600">
        Olá{user?.user_metadata?.full_name ? `, ${String(user.user_metadata.full_name)}` : ''}. Para
        começar, crie sua empresa ou entre em uma com convite.
      </p>

      {error && (
        <Alert variant="error" title="Não foi possível concluir o cadastro" className="mb-4">
          {error}
        </Alert>
      )}

      <div className="mb-4 flex gap-2">
        <Button
          variant={mode === 'create' ? 'primary' : 'secondary'}
          onClick={() => setMode('create')}
        >
          Criar uma empresa
        </Button>
        <Button variant={mode === 'join' ? 'primary' : 'secondary'} onClick={() => setMode('join')}>
          Entrar com convite
        </Button>
      </div>

      {mode === 'create' ? (
        <Card>
          <CardHeader
            title="Cadastrar minha empresa"
            subtitle="Você será o administrador da empresa e poderá convidar sua equipe depois."
          />
          <CardBody>
            <form onSubmit={createForm.handleSubmit(onCreate)} className="space-y-4" noValidate>
              <Field label="Razão social *" error={createForm.formState.errors.legalName?.message}>
                <Input
                  placeholder="Imobiliária Exemplo LTDA"
                  {...createForm.register('legalName')}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome fantasia" error={createForm.formState.errors.tradeName?.message}>
                  <Input placeholder="Imobiliária Exemplo" {...createForm.register('tradeName')} />
                </Field>
                <Field label="CNPJ" error={createForm.formState.errors.cnpj?.message}>
                  <Input placeholder="00.000.000/0001-00" {...createForm.register('cnpj')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="E-mail da empresa *"
                  error={createForm.formState.errors.email?.message}
                >
                  <Input
                    type="email"
                    placeholder="contato@empresa.com"
                    {...createForm.register('email')}
                  />
                </Field>
                <Field
                  label="Telefone / WhatsApp"
                  error={createForm.formState.errors.phone?.message}
                >
                  <Input placeholder="(67) 99999-0000" {...createForm.register('phone')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Cidade" error={createForm.formState.errors.addressCity?.message}>
                  <Input {...createForm.register('addressCity')} />
                </Field>
                <Field
                  label="Estado (sigla)"
                  error={createForm.formState.errors.addressState?.message}
                >
                  <Input maxLength={2} {...createForm.register('addressState')} />
                </Field>
              </div>
              <Field
                label="CRECI jurídico"
                error={createForm.formState.errors.creciJuridico?.message}
              >
                <Input placeholder="CRECI-J 000000" {...createForm.register('creciJuridico')} />
              </Field>
              <Button type="submit" loading={createForm.formState.isSubmitting} className="w-full">
                Criar empresa e entrar
              </Button>
            </form>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Entrar em uma empresa"
            subtitle="O administrador gerou um código de convite único para você, já com seu perfil definido."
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
      )}
    </div>
  );
}
