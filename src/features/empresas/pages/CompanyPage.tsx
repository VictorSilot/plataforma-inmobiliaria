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
  legal_name: z.string().min(2, 'Informe a razão social.'),
  trade_name: z.string().optional(),
  cnpj: z.string().optional(),
  email: z.string().email('Informe um e-mail válido.'),
  phone: z.string().optional(),
  address_city: z.string().optional(),
  address_state: z.string().max(2, 'Use a sigla do estado (ex.: MS).').optional(),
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

  if (isLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company) return <Alert variant="warning">Você ainda não tem uma empresa.</Alert>;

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
      setMessage({ type: 'success', text: 'Dados da empresa atualizados.' });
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
        <h1 className="text-2xl font-bold text-slate-900">Minha empresa</h1>

        {message && (
          <Alert variant={message.type === 'success' ? 'success' : 'error'}>{message.text}</Alert>
        )}

        <Card>
          <CardHeader
            title="Dados da empresa"
            subtitle="Somente administradores podem editá-los."
          />
          <CardBody>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <Field label="Razão social *" error={errors.legal_name?.message}>
                <Input {...register('legal_name')} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome fantasia" error={errors.trade_name?.message}>
                  <Input {...register('trade_name')} />
                </Field>
                <Field label="CNPJ" error={errors.cnpj?.message}>
                  <Input {...register('cnpj')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="E-mail *" error={errors.email?.message}>
                  <Input type="email" {...register('email')} />
                </Field>
                <Field label="Telefone / WhatsApp" error={errors.phone?.message}>
                  <Input {...register('phone')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Cidade" error={errors.address_city?.message}>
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
                Salvar alterações
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Convites"
            subtitle="Compartilhe este identificador com a pessoa convidada para que ela entre na empresa."
          />
          <CardBody className="space-y-3">
            <Field label="Identificador da empresa (para convites)">
              <div className="flex gap-2">
                <Input readOnly value={company.id} aria-label="Identificador da empresa" />
                <Button variant="secondary" onClick={copyCompanyId}>
                  {copied ? 'Copiado' : 'Copiar'}
                </Button>
              </div>
            </Field>
            <Alert variant="info">
              A pessoa convidada recebe primeiro um link de acesso por e-mail (em «Usuários e
              perfis» → «Convidar usuário») e depois entra com este identificador. Ao entrar, ela
              não tem perfis: atribua-os em «Usuários e perfis».
            </Alert>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
