import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { updateCompany } from '../services/companies';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { RequireRole } from '@/components/guards';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/utils';

const companySchema = z.object({
  legal_name: z.string().min(2, 'Introduce la razón social.'),
  trade_name: z.string().optional(),
  cnpj: z.string().optional(),
  email: z.string().email('Introduce un correo válido.'),
  phone: z.string().optional(),
  address_city: z.string().optional(),
  address_state: z.string().max(2, 'Usa la sigla del estado (p. ej. MS).').optional(),
  creci_juridico: z.string().optional(),
});

type CompanyForm = z.infer<typeof companySchema>;

export function CompanyPage() {
  const { company, isLoading } = useCurrentCompany();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CompanyForm>({
    resolver: zodResolver(companySchema),
    values: company
      ? {
          legal_name: company.legal_name,
          trade_name: company.trade_name ?? '',
          cnpj: company.cnpj ?? '',
          email: company.email,
          phone: company.phone ?? '',
          address_city: company.address_city ?? '',
          address_state: company.address_state ?? '',
          creci_juridico: company.creci_juridico ?? '',
        }
      : undefined,
  });

  if (isLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company) return <Alert variant="warning">No tienes empresa todavía.</Alert>;

  const onSubmit = async (values: CompanyForm) => {
    setMessage(null);
    try {
      await updateCompany(company.id, {
        legal_name: values.legal_name,
        trade_name: values.trade_name || null,
        cnpj: values.cnpj || null,
        email: values.email,
        phone: values.phone || null,
        address_city: values.address_city || null,
        address_state: values.address_state || null,
        creci_juridico: values.creci_juridico || null,
      });
      setMessage({ type: 'success', text: 'Datos de la empresa actualizados.' });
    } catch (error) {
      setMessage({ type: 'error', text: errorMessage(error) });
    }
  };

  const copyCompanyId = async () => {
    try {
      await navigator.clipboard.writeText(company.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <RequireRole roles={['admin']}>
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Mi empresa</h1>

        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}

        <Card>
          <CardHeader
            title="Datos de la empresa"
            subtitle="Solo los administradores pueden editarlos."
          />
          <CardBody>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <Field label="Razón social *" error={errors.legal_name?.message}>
                <Input {...register('legal_name')} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre fantasia" error={errors.trade_name?.message}>
                  <Input {...register('trade_name')} />
                </Field>
                <Field label="CNPJ" error={errors.cnpj?.message}>
                  <Input {...register('cnpj')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Correo *" error={errors.email?.message}>
                  <Input type="email" {...register('email')} />
                </Field>
                <Field label="Teléfono / WhatsApp" error={errors.phone?.message}>
                  <Input {...register('phone')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ciudad" error={errors.address_city?.message}>
                  <Input {...register('address_city')} />
                </Field>
                <Field label="Estado (sigla)" error={errors.address_state?.message}>
                  <Input maxLength={2} {...register('address_state')} />
                </Field>
              </div>
              <Field label="CRECI jurídico" error={errors.creci_juridico?.message}>
                <Input {...register('creci_juridico')} />
              </Field>
              <Button type="submit" loading={isSubmitting}>
                Guardar cambios
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Invitaciones"
            subtitle="Comparte este identificador con la persona invitada para que se una a la empresa."
          />
          <CardBody className="space-y-3">
            <Field label="Identificador de la empresa (para invitaciones)">
              <div className="flex gap-2">
                <Input readOnly value={company.id} aria-label="Identificador de la empresa" />
                <Button variant="secondary" onClick={copyCompanyId}>
                  {copied ? 'Copiado' : 'Copiar'}
                </Button>
              </div>
            </Field>
            <Alert variant="info">
              El invitado recibe primero un enlace de acceso por correo (desde «Usuarios y roles» →
              «Invitar usuario») y después se une con este identificador. Al entrar no tiene roles:
              asígnaselos en «Usuarios y roles».
            </Alert>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
