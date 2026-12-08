import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui';
import { RequireRole } from '@/components/guards';
import { createValuation } from '../services/valuations';
import { listValuationOptions } from '../services/lookups';
import { VALUATION_METHOD_LABELS, VALUATION_PURPOSE_LABELS } from '../types';
import { valuationSchema, type ValuationFormValues } from '../validation';

/**
 * Alta de una evaluación (Etapa 10).
 *
 * La evaluación nace en estado 'solicitada'. El inmueble es opcional
 * en este paso (el modelo lo permite): se puede vincular después.
 * Los datos de mercado son solo referencias que el usuario escribe;
 * nada aquí inventa valores de mercado ni comparables.
 */
export function ValuationFormPage() {
  const { companyId } = useCurrentCompany();
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const optionsQuery = useQuery({
    queryKey: ['company', companyId, 'valuation-options'],
    queryFn: () => listValuationOptions(companyId as string),
    enabled: Boolean(companyId),
  });
  const options = optionsQuery.data;

  const form = useForm<ValuationFormValues>({
    resolver: zodResolver(valuationSchema),
    defaultValues: {
      property_id: null,
      requester_id: '',
      appraiser_id: null,
      purpose: 'sale',
      method: 'comparative',
      indice_referencia: '',
      fuente_datos_mercado: '',
      conclusion_notes: '',
    },
  });

  async function onSubmit(values: ValuationFormValues) {
    if (!companyId) return;
    setSubmitError(null);
    try {
      const valuation = await createValuation(companyId, values);
      navigate(`/evaluaciones/${valuation.id}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear la evaluación.');
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nueva evaluación</h1>
          <p className="text-slate-600">
            Evaluación vinculada a un inmueble y a su solicitante. Los comparables se añaden después, en
            la ficha de la evaluación.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">No se pudieron cargar los datos para el formulario.</Alert>
        )}

        <Card>
          <CardHeader
            title="Datos de la evaluación"
            subtitle="El método comparativo es el habitual; el método definitivo lo confirma Victor (decisión 10 del plan, pendiente)."
          />
          <CardBody>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {submitError && <Alert variant="error">{submitError}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Inmueble (opcional)" error={form.formState.errors.property_id?.message}>
                  <Select
                    {...form.register('property_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sin inmueble vinculado todavía</option>
                    {options?.properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.code} — {property.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Solicitante *" error={form.formState.errors.requester_id?.message}>
                  <Select {...form.register('requester_id')} disabled={!options}>
                    <option value="">Selecciona…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Evaluador (opcional)" error={form.formState.errors.appraiser_id?.message}>
                  <Select
                    {...form.register('appraiser_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sin evaluador asignado</option>
                    {options?.appraisers.map((appraiser) => (
                      <option key={appraiser.id} value={appraiser.id}>
                        {appraiser.full_name} · CRECI {appraiser.creci}/{appraiser.creci_state}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Finalidad *" error={form.formState.errors.purpose?.message}>
                  <Select {...form.register('purpose')}>
                    {Object.entries(VALUATION_PURPOSE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Método *" error={form.formState.errors.method?.message}>
                  <Select {...form.register('method')}>
                    {Object.entries(VALUATION_METHOD_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Índice de referencia (opcional)"
                  error={form.formState.errors.indice_referencia?.message}
                  hint="Índice de mercado que se usa como referencia, si lo hay."
                >
                  <Input placeholder="Ej.: índice de precios de la zona" {...form.register('indice_referencia')} />
                </Field>
                <Field
                  label="Fuente de los datos de mercado (opcional)"
                  error={form.formState.errors.fuente_datos_mercado?.message}
                >
                  <Input placeholder="Ej.: base interna, portal, registro" {...form.register('fuente_datos_mercado')} />
                </Field>
              </div>
              <Field label="Fundamentación inicial (opcional)" error={form.formState.errors.conclusion_notes?.message}>
                <Textarea placeholder="Notas iniciales sobre la evaluación." {...form.register('conclusion_notes')} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={form.formState.isSubmitting}>
                  Crear evaluación
                </Button>
                <Button type="button" variant="secondary" onClick={() => navigate('/evaluaciones')}>
                  Cancelar
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </RequireRole>
  );
}
