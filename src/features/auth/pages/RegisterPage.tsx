import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthLayout } from '../components/AuthLayout';
import { signUpWithPassword } from '../services/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const registerSchema = z
  .object({
    fullName: z.string().min(2, 'Informe seu nome completo.'),
    email: z.string().email('Informe um e-mail válido.'),
    password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme sua senha.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'As senhas não coincidem.',
    path: ['confirmPassword'],
  });

type RegisterForm = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  async function onSubmit(values: RegisterForm) {
    setFormError(null);
    try {
      const result = await signUpWithPassword(values.fullName, values.email, values.password);
      if (result.needsConfirmation) {
        setNeedsConfirmation(true);
      } else {
        navigate('/empresas/nueva', { replace: true });
      }
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  if (needsConfirmation) {
    return (
      <AuthLayout title="Confirme seu e-mail" subtitle="Você já está quase lá.">
        <Alert variant="success" title="Conta criada">
          Enviamos um e-mail de confirmação. Abra-o e siga o link para ativar sua conta; depois você
          poderá criar sua empresa ou entrar em uma com convite.
        </Alert>
        <p className="mt-4 text-sm">
          <Link to="/login" className="text-emerald-700 hover:underline">
            Voltar para entrar
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Criar conta"
      subtitle="Crie seu usuário; depois você cadastrará sua empresa ou entrará em uma com convite."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="Não foi possível criar a conta">
            {formError}
          </Alert>
        )}
        <Field label="Nome completo" error={errors.fullName?.message}>
          <Input
            type="text"
            autoComplete="name"
            placeholder="Maria Silva"
            {...register('fullName')}
          />
        </Field>
        <Field label="E-mail" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            {...register('email')}
          />
        </Field>
        <Field label="Senha" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar senha" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Criar conta
        </Button>
      </form>
      <p className="mt-4 text-sm">
        Já tem conta?{' '}
        <Link to="/login" className="text-emerald-700 hover:underline">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
