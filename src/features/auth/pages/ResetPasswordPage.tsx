import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthLayout } from '../components/AuthLayout';
import { updatePassword } from '../services/auth';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const resetSchema = z
  .object({
    password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme sua senha.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'As senhas não coincidem.',
    path: ['confirmPassword'],
  });

type ResetForm = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useCurrentUser();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({ resolver: zodResolver(resetSchema) });

  async function onSubmit(values: ResetForm) {
    setFormError(null);
    try {
      await updatePassword(values.password);
      // Para o painel de administração (Etapa 17: '/' é o site público).
      navigate('/panel', { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  if (isLoading) {
    return (
      <AuthLayout title="Redefinir senha">
        <p className="text-sm text-slate-500">Verificando o link…</p>
      </AuthLayout>
    );
  }

  // Sem sessão de recuperação (link expirado ou aberto sem o link):
  // não é possível trocar a senha por aqui.
  if (!isAuthenticated) {
    return (
      <AuthLayout title="Link inválido" subtitle="O link expirou ou já foi usado.">
        <Alert variant="warning">
          Para redefinir sua senha, você precisa abrir o link que enviamos por e-mail. Se ele
          expirou, solicite um novo.
        </Alert>
        <p className="mt-4 text-sm">
          <Link to="/recuperar" className="text-emerald-700 hover:underline">
            Solicitar um novo link
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Criar nova senha" subtitle="Escolha uma senha segura.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="Não foi possível atualizar a senha">
            {formError}
          </Alert>
        )}
        <Field label="Nova senha" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar senha" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Salvar senha
        </Button>
      </form>
    </AuthLayout>
  );
}
