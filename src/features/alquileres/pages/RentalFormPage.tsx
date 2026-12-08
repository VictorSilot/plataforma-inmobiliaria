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
 * Alta de un alquiler (Etapa 7).
 *
 * La comisión de administración, la multa y el interés son OPCIONALES:
 * si la empresa no los define, el contrato queda sin regla de mora y
 * sin comisión, y la interfaz lo dice en cada sitio donde importaría.
 * Nada aquí tiene un valor por defecto inventado.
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
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear el alquiler.');
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nuevo alquiler</h1>
          <p className="text-slate-600">
            Contrato de alquiler vinculado a inmueble, propietario, inquilino y corredor.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">No se pudieron cargar los datos para el formulario.</Alert>
        )}

        <Card>
          <CardHeader title="Datos del alquiler" subtitle="Los campos de comisión y mora son opcionales: sin ellos no se calcula comisión ni multa." />
          <CardBody>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {submitError && <Alert variant="error">{submitError}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Inmueble" error={form.formState.errors.property_id?.message}>
                  <Select {...form.register('property_id')} disabled={!options}>
                    <option value="">Selecciona…</option>
                    {options?.properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.code} — {property.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Corredor (opcional)" error={form.formState.errors.broker_id?.message}>
                  <Select
                    {...form.register('broker_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sin corredor</option>
                    {options?.brokers.map((broker) => (
                      <option key={broker.id} value={broker.id}>
                        {broker.full_name} · CRECI {broker.creci}/{broker.creci_state}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Propietario" error={form.formState.errors.owner_id?.message}>
                  <Select {...form.register('owner_id')} disabled={!options}>
                    <option value="">Selecciona…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Inquilino" error={form.formState.errors.tenant_id?.message}>
                  <Select {...form.register('tenant_id')} disabled={!options}>
                    <option value="">Selecciona…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Inicio de vigencia" error={form.formState.errors.start_date?.message}>
                  <Input type="date" {...form.register('start_date')} />
                </Field>
                <Field label="Fin de vigencia" error={form.formState.errors.end_date?.message}>
                  <Input type="date" {...form.register('end_date')} />
                </Field>
                <Field label="Valor mensual (R$)" error={form.formState.errors.monthly_value?.message}>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...form.register('monthly_value', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Día de vencimiento (1–31)" error={form.formState.errors.due_day?.message}>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    {...form.register('due_day', { valueAsNumber: true })}
                  />
                </Field>
                <Field label="Garantía" error={form.formState.errors.guarantee_type?.message}>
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
                label="Detalles de la garantía"
                error={form.formState.errors.guarantee_details?.message}
              >
                <Textarea {...form.register('guarantee_details')} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Comisión de administración (%) — opcional"
                  hint="Si se deja en blanco, la liquidación no retiene comisión."
                  error={form.formState.errors.admin_commission_percent?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sin comisión configurada"
                    {...form.register('admin_commission_percent', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
                <Field
                  label="Índice de reajuste — opcional"
                  hint="Texto libre (IPCA, IGPM…). No se impone ningún índice."
                  error={form.formState.errors.adjustment_index?.message}
                >
                  <Input placeholder="Ej.: IPCA" {...form.register('adjustment_index')} />
                </Field>
                <Field
                  label="Periodicidad del reajuste (meses) — opcional"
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
                  hint="Sin multa configurada no se calcula multa."
                  error={form.formState.errors.fine_percent?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sin regla de mora"
                    {...form.register('fine_percent', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
                <Field
                  label="Interés moratorio mensual (%) — opcional"
                  hint="Sin interés configurado no se calcula interés."
                  error={form.formState.errors.interest_percent_monthly?.message}
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="Sin regla de mora"
                    {...form.register('interest_percent_monthly', {
                      setValueAs: (value: string) => (value === '' ? null : Number(value)),
                    })}
                  />
                </Field>
              </div>

              <Button type="submit" loading={form.formState.isSubmitting} disabled={!options}>
                Crear alquiler
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
