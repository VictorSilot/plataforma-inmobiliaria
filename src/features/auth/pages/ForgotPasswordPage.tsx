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
  email: z.string().email('Introduce un correo válido.'),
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
        title="Revisa tu correo"
        subtitle="Te enviamos un enlace para restablecer tu contraseña."
      >
        <Alert variant="success">
          Si existe una cuenta con ese correo, recibirás un enlace de un solo uso para crear una
          contraseña nueva. El enlace caduca pronto; si no lo ves, revisa la carpeta de spam.
        </Alert>
        <p className="mt-4 text-sm">
          <Link to="/login" className="text-emerald-700 hover:underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Recuperar contraseña"
      subtitle="Te enviaremos un enlace para crear una contraseña nueva."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="No se pudo enviar el correo">
            {formError}
          </Alert>
        )}
        <Field label="Correo electrónico" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="tu@correo.com"
            {...register('email')}
          />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Enviar enlace
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link to="/login" className="text-emerald-700 hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </AuthLayout>
  );
}
