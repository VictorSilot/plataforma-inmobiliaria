import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthLayout } from '../components/AuthLayout';
import { sendPasswordResetEmail } from '../services/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const forgotSchema = z.object({
  email: z.string().email('Informe um e-mail válido.'),
});

type ForgotForm = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema) });

  async function onSubmit(values: ForgotForm) {
    setFormError(null);
    try {
      await sendPasswordResetEmail(values.email);
      setSent(true);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  if (sent) {
    return (
      <AuthLayout
        title="Verifique seu e-mail"
        subtitle="Enviamos um link para você redefinir sua senha."
      >
        <Alert variant="success">
          Se existir uma conta com esse e-mail, você receberá um link de uso único para criar uma
          nova senha. O link expira em breve; se não o encontrar, verifique a caixa de spam.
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
      title="Recuperar senha"
      subtitle="Enviaremos um link para você criar uma nova senha."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="Não foi possível enviar o e-mail">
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
        <Button type="submit" loading={isSubmitting} className="w-full">
          Enviar link
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link to="/login" className="text-emerald-700 hover:underline">
          Voltar para entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
