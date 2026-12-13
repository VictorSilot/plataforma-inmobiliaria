import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { createRental, listRentalOptions } from '../services/rentals';
import { GUARANTEE_TYPE_LABELS, RENTAL_CONTRACT_STATUS_LABELS } from '../types';
import { rentalContractSchema, type RentalContractFormValues } from '../validation';

/**
 * Cadastro de uma locação (Etapa 7).
 *
 * A comissão de administração, a multa e os juros são OPCIONAIS:
 * se a empresa não os definir, o contrato fica sem regra de mora e
 * sem comissão, e a interface diz isso em cada lugar onde importaria.
 * Nada aqui tem um valor padrão inventado.
 */
export function RentalFormPage() {
  const { companyId } = useCurrentCompany();
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'rental-options'],
    queryFn: () => listRentalOptions(companyId as string),
    enabled: Boolean(companyId),
  });
  const options = optionsQuery.data;

  const form = useForm<RentalContractFormValues>({
    resolver: zodResolver(rentalContractSchema),
    defaultValues: {
      property_id: '',
      owner_id: '',
      tenant_id: '',
      broker_id: null,
      start_date: '',
      end_date: '',
      monthly_value: undefined,
      due_day: 10,
      guarantee_type: 'none',
      guarantee_details: '',
      admin_commission_percent: null,
      adjustment_index: '',
      adjustment_period_months: null,
      fine_percent: null,
      interest_percent_monthly: null,
      status: 'draft',
    },
  });

  async function onSubmit(values: RentalContractFormValues) {
    if (!companyId) return;
    setSubmitError(null);
    try {
      const rental = await createRental(companyId, values);
      navigate(`/alquileres/${rental.id}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Não foi possível criar a locação.');
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nova locação</h1>
          <p className="text-slate-600">
            Contrato de locação vinculado a imóvel, proprietário, locatário e corretor.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">Não foi possível carregar os dados para o formulário.</Alert>
        )}

        <Card>
          <CardHeader title="Dados da locação" subtitle="Os campos de comissão e mora são opcionais: sem eles não se calcula comissão nem multa." />
          <CardBody>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {submitError && <Alert variant="error">{submitError}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Imóvel" error={form.formState.errors.property_id?.message}>
                  <Select {...form.register('property_id')} disabled={!options}>
                    <option value="">Selecione…</option>
                    {options?.properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.code} — {property.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Corretor (opcional)" error={form.formState.errors.broker_id?.message}>
                  <Select
                    {...form.register('broker_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sem corretor</option>
                    {options?.brokers.map((broker) => (
                      <option key={broker.id} value={broker.id}>
                        {broker.full_name} · CRECI {broker.creci}/{broker.creci_state}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Proprietário" error={form.formState.errors.owner_id?.message}>
                  <Select {...form.register('owner_id')} disabled={!options}>
                    <option value="">Selecione…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Locatário" error={form.formState.errors.tenant_id?.message}>
                  <Select {...form.register('tenant_id')} disabled={!options}>
                    <option value="">Selecione…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Início de vigência" error={form.formState.errors.start_date?.message}>
                  <Input type="date" {...form.register('start_date')} />
                </Field>
                <Field label="Fim de vigência" error={form.formState.errors.end_date?.message}>
                  <Input type="date" {...form.register('end_date')} />
                </Field>
                <Field label="Valor mensal (R$)" error={form.formState.errors.monthly_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...form.register('monthly_value', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Dia de vencimento (1–31)" error={form.formState.errors.due_day?.message}>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    {...form.register('due_day', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Garantia" error={form.formState.errors.guarantee_type?.message}>
                  <Select {...form.register('guarantee_type')}>
                    {Object.entries(GUARANTEE_TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Estado" error={form.formState.errors.status?.message}>
                  <Select {...form.register('status')}>
                    {Object.entries(RENTAL_CONTRACT_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field
                label="Detalhes da garantia"
                error={form.formState.errors.guarantee_details?.message}
              >
                <Textarea {...form.register('guarantee_details')} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Comissão de administração (%) — opcional"
                  hint="Se ficar em branco, o repasse não retém comissão."
                  error={form.formState.errors.admin_commission_percent?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sem comissão configurada"
                    {...form.register('admin_commission_percent', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
                <Field
                  label="Índice de reajuste — opcional"
                  hint="Texto livre (IPCA, IGPM…). Nenhum índice é imposto."
                  error={form.formState.errors.adjustment_index?.message}
                >
                  <Input placeholder="Ex.: IPCA" {...form.register('adjustment_index')} />
                </Field>
                <Field
                  label="Periodicidade do reajuste (meses) — opcional"
                  error={form.formState.errors.adjustment_period_months?.message}
                >
                  <Input
                    type="number"
                    min="1"
                    {...form.register('adjustment_period_months', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
                <Field
                  label="Multa por atraso (%) — opcional"
                  hint="Sem multa configurada, não se calcula multa."
                  error={form.formState.errors.fine_percent?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sem regra de mora"
                    {...form.register('fine_percent', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
                <Field
                  label="Juros de mora mensais (%) — opcional"
                  hint="Sem juros configurados, não se calculam juros."
                  error={form.formState.errors.interest_percent_monthly?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sem regra de mora"
                    {...form.register('interest_percent_monthly', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
              </div>

              <Button type="submit" loading={form.formState.isSubmitting} disabled={!options}>
                Criar locação
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
