import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createCompanyWithAdminProfile, joinCompany } from '../services/companies';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const createCompanySchema = z.object({
  legalName: z.string().min(2, 'Introduce la razón social.'),
  tradeName: z.string().optional(),
  cnpj: z.string().optional(),
  email: z.string().email('Introduce un correo válido.'),
  phone: z.string().optional(),
  addressCity: z.string().optional(),
  addressState: z.string().max(2, 'Usa la sigla del estado (p. ej. MS).').optional(),
  creciJuridico: z.string().optional(),
});

const joinCompanySchema = z.object({
  companyId: z.string().uuid('Introduce el identificador de la empresa (formato UUID).'),
});

type CreateCompanyForm = z.infer<typeof createCompanySchema>;
type JoinCompanyForm = z.infer<typeof joinCompanySchema>;

/**
 * Alta inicial tras el registro: el usuario crea su empresa (y se
 * convierte en su administrador) o se une a una empresa con invitación.
 * Sin perfil no se puede entrar al resto de la aplicación (RequireAuth).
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
      // Al panel de administración (Etapa 17: '/' es la web pública).
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function onJoin(values: JoinCompanyForm) {
    setError(null);
    try {
      await joinCompany(values.companyId);
      // Al panel de administración (Etapa 17: '/' es la web pública).
      navigate('/panel', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="mb-1 text-2xl font-bold text-slate-900">Bienvenido a la plataforma</h1>
      <p className="mb-6 text-slate-600">
        Hola{user?.user_metadata?.full_name ? `, ${String(user.user_metadata.full_name)}` : ''}.
        Para empezar, crea tu empresa o únete a una con invitación.
      </p>

      {error && (
        <Alert variant="error" title="No se pudo completar el alta" className="mb-4">
          {error}
        </Alert>
      )}

      <div className="mb-4 flex gap-2">
        <Button
          variant={mode === 'create' ? 'primary' : 'secondary'}
          onClick={() => setMode('create')}
        >
          Crear una empresa
        </Button>
        <Button variant={mode === 'join' ? 'primary' : 'secondary'} onClick={() => setMode('join')}>
          Unirme con invitación
        </Button>
      </div>

      {mode === 'create' ? (
        <Card>
          <CardHeader
            title="Registrar mi empresa"
            subtitle="Serás el administrador de la empresa y podrás invitar a tu equipo después."
          />
          <CardBody>
            <form onSubmit={createForm.handleSubmit(onCreate)} className="space-y-4" noValidate>
              <Field label="Razón social *" error={createForm.formState.errors.legalName?.message}>
                <Input
                  placeholder="Inmobiliaria Ejemplo LTDA"
                  {...createForm.register('legalName')}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Nombre fantasia"
                  error={createForm.formState.errors.tradeName?.message}
                >
                  <Input placeholder="Inmobiliaria Ejemplo" {...createForm.register('tradeName')} />
                </Field>
                <Field label="CNPJ" error={createForm.formState.errors.cnpj?.message}>
                  <Input placeholder="00.000.000/0001-00" {...createForm.register('cnpj')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Correo de la empresa *"
                  error={createForm.formState.errors.email?.message}
                >
                  <Input
                    type="email"
                    placeholder="contacto@empresa.com"
                    {...createForm.register('email')}
                  />
                </Field>
                <Field
                  label="Teléfono / WhatsApp"
                  error={createForm.formState.errors.phone?.message}
                >
                  <Input placeholder="(67) 99999-0000" {...createForm.register('phone')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ciudad" error={createForm.formState.errors.addressCity?.message}>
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
                Crear empresa y entrar
              </Button>
            </form>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Unirme a una empresa"
            subtitle="Tu administrador te envió un enlace de acceso por correo y te compartió el identificador de la empresa."
          />
          <CardBody>
            <form onSubmit={joinForm.handleSubmit(onJoin)} className="space-y-4" noValidate>
              <Field
                label="Identificador de la empresa *"
                error={joinForm.formState.errors.companyId?.message}
                hint="El administrador lo encuentra en «Mi empresa», en el apartado de invitaciones."
              >
                <Input
                  placeholder="00000000-0000-0000-0000-000000000000"
                  {...joinForm.register('companyId')}
                />
              </Field>
              <Alert variant="info">
                Al unirte, tu perfil se crea en esa empresa sin roles. El administrador te asignará
                tus roles después, en «Usuarios y roles».
              </Alert>
              <Button type="submit" loading={joinForm.formState.isSubmitting} className="w-full">
                Unirme a la empresa
              </Button>
            </form>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
