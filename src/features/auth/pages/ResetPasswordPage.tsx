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
    password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirma tu contraseña.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Las contraseñas no coinciden.',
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
      // Al panel de administración (Etapa 17: '/' es la web pública).
      navigate('/panel', { replace: true });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  }

  if (isLoading) {
    return (
      <AuthLayout title="Restablecer contraseña">
        <p className="text-sm text-slate-500">Comprobando el enlace…</p>
      </AuthLayout>
    );
  }

  // Sin sesión de recuperación (enlace caducado o abierto sin el enlace):
  // no se puede cambiar la contraseña desde aquí.
  if (!isAuthenticated) {
    return (
      <AuthLayout title="Enlace no válido" subtitle="El enlace caducó o ya se usó.">
        <Alert variant="warning">
          Para restablecer tu contraseña necesitas abrir el enlace que te enviamos por correo. Si
          caducó, solicita uno nuevo.
        </Alert>
        <p className="mt-4 text-sm">
          <Link to="/recuperar" className="text-emerald-700 hover:underline">
            Solicitar un enlace nuevo
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Crear contraseña nueva" subtitle="Elige una contraseña segura.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="No se pudo actualizar la contraseña">
            {formError}
          </Alert>
        )}
        <Field label="Contraseña nueva" error={errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirmar contraseña" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Guardar contraseña
        </Button>
      </form>
    </AuthLayout>
  );
}
