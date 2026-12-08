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
    fullName: z.string().min(2, 'Introduce tu nombre completo.'),
    email: z.string().email('Introduce un correo válido.'),
    password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirma tu contraseña.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Las contraseñas no coinciden.',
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
      <AuthLayout title="Confirma tu correo" subtitle="Ya casi estás dentro.">
        <Alert variant="success" title="Cuenta creada">
          Te enviamos un correo de confirmación. Ábrelo y sigue el enlace para activar tu cuenta;
          después podrás crear tu empresa o unirte a una con invitación.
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
      title="Crear cuenta"
      subtitle="Crea tu usuario; después registrarás tu empresa o te unirás a una con invitación."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="No se pudo crear la cuenta">
            {formError}
          </Alert>
        )}
        <Field label="Nombre completo" error={errors.fullName?.message}>
          <Input
            type="text"
            autoComplete="name"
            placeholder="María López"
            {...register('fullName')}
          />
        </Field>
        <Field label="Correo electrónico" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="tu@correo.com"
            {...register('email')}
          />
        </Field>
        <Field label="Contraseña" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar contraseña" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Crear cuenta
        </Button>
      </form>
      <p className="mt-4 text-sm">
        ¿Ya tienes cuenta?{' '}
        <Link to="/login" className="text-emerald-700 hover:underline">
          Iniciar sesión
        </Link>
      </p>
    </AuthLayout>
  );
}
