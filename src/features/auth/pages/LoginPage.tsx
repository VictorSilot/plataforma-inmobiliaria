import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthLayout } from '../components/AuthLayout';
import { signInWithPassword } from '../services/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  // Sem destino prévio, vai para o painel de administração (Etapa 17: o
  // início do painel mudou de '/' para '/panel'; '/' é o site público).
  const from = (location.state as { from?: string } | null)?.from ?? '/panel';

  async function onSubmit(values: LoginForm) {
    setFormError(null);
    try {
      await signInWithPassword(values.email, values.password);
      navigate(from, { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  return (
    <AuthLayout title="Entrar" subtitle="Acesse com seu e-mail e sua senha.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="Não foi possível entrar">
            {formError}
          </Alert>
        )}
        <Field label="E-mail" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            {...register('email')}
          />
        </Field>
        <Field label="Senha" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Entrar
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/recuperar" className="text-emerald-700 hover:underline">
          Esqueceu sua senha?
        </Link>
        <Link to="/registro" className="text-emerald-700 hover:underline">
          Criar conta
        </Link>
      </div>
    </AuthLayout>
  );
}
