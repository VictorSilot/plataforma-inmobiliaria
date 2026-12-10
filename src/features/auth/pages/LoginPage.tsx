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
  email: z.string().email('Introduce un correo válido.'),
  password: z.string().min(1, 'Introduce tu contraseña.'),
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

  // Sin destino previo, al panel de administración (Etapa 17: el
  // inicio del panel se mudó de '/' a '/panel'; '/' es la web pública).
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
    <AuthLayout title="Iniciar sesión" subtitle="Accede con tu correo y contraseña.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="error" title="No se pudo iniciar sesión">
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
        <Field label="Contraseña" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        <Button type="submit" loading={isSubmitting} className="w-full">
          Entrar
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/recuperar" className="text-emerald-700 hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
        <Link to="/registro" className="text-emerald-700 hover:underline">
          Crear cuenta
        </Link>
      </div>
    </AuthLayout>
  );
}
