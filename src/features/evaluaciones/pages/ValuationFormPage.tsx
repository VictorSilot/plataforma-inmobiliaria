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
 * Criação de uma avaliação (Etapa 10).
 *
 * A avaliação nasce em estado 'solicitada'. O imóvel é opcional
 * neste passo (o modelo permite): pode ser vinculado depois.
 * Os dados de mercado são só referências que o usuário escreve;
 * nada aqui inventa valores de mercado nem comparáveis.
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
      setSubmitError(error instanceof Error ? error.message : 'Não foi possível criar a avaliação.');
    }
  }

  return (
    <RequireRole roles={['admin', 'assistant', 'broker', 'appraiser']}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Nova avaliação</h1>
          <p className="text-slate-600">
            Avaliação vinculada a um imóvel e ao seu solicitante. Os comparáveis são adicionados depois, na
            ficha da avaliação.
          </p>
        </div>

        {optionsQuery.isError && (
          <Alert variant="error">Não foi possível carregar os dados para o formulário.</Alert>
        )}

        <Card>
          <CardHeader
            title="Dados da avaliação"
            subtitle="O método comparativo é o habitual; o método definitivo o confirma Victor (decisão 10 do plano, pendente)."
          />
          <CardBody>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {submitError && <Alert variant="error">{submitError}</Alert>}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Imóvel (opcional)" error={form.formState.errors.property_id?.message}>
                  <Select
                    {...form.register('property_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sem imóvel vinculado ainda</option>
                    {options?.properties.map((property) => (
                      <option key={property.id} value={property.id}>
                        {property.code} — {property.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Solicitante *" error={form.formState.errors.requester_id?.message}>
                  <Select {...form.register('requester_id')} disabled={!options}>
                    <option value="">Selecione…</option>
                    {options?.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.full_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Avaliador (opcional)" error={form.formState.errors.appraiser_id?.message}>
                  <Select
                    {...form.register('appraiser_id', {
                      setValueAs: (value: string) => (value === '' ? null : value),
                    })}
                    disabled={!options}
                  >
                    <option value="">Sem avaliador atribuído</option>
                    {options?.appraisers.map((appraiser) => (
                      <option key={appraiser.id} value={appraiser.id}>
                        {appraiser.full_name} · CRECI {appraiser.creci}/{appraiser.creci_state}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Finalidade *" error={form.formState.errors.purpose?.message}>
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
                  label="Índice de referência (opcional)"
                  error={form.formState.errors.indice_referencia?.message}
                  hint="Índice de mercado que se usa como referência, se houver."
                >
                  <Input placeholder="Ex.: índice de preços da zona" {...form.register('indice_referencia')} />
                </Field>
                <Field
                  label="Fonte dos dados de mercado (opcional)"
                  error={form.formState.errors.fuente_datos_mercado?.message}
                >
                  <Input placeholder="Ex.: base interna, portal, registro" {...form.register('fuente_datos_mercado')} />
                </Field>
              </div>
              <Field label="Fundamentação inicial (opcional)" error={form.formState.errors.conclusion_notes?.message}>
                <Textarea placeholder="Notas iniciais sobre a avaliação." {...form.register('conclusion_notes')} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={form.formState.isSubmitting}>
                  Criar avaliação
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
