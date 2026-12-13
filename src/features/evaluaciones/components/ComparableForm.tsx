import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import {
  COMPARABLE_SOURCE_LABELS,
  VALUATION_PROPERTY_CONDITION_LABELS,
  VALUATION_PROPERTY_TYPE_LABELS,
  type Comparable,
} from '../types';
import { comparableSchema, type ComparableFormValues } from '../validation';

/**
 * Formulário de comparável (Etapa 10).
 *
 * Se usa na biblioteca de comparáveis e ao criar um comparável
 * vinculado a uma avaliação. A FONTE é obrigatória: sem fonte
 * não há comparável válido nem cálculo possível.
 */

export interface ComparableFormProps {
  /** Comparável a ser editado (null para criar um novo). */
  comparable?: Comparable | null;
  /** Avaliação à qual será vinculado o comparável novo (null = biblioteca). */
  valuationId?: string | null;
  onSubmit: (values: ComparableFormValues) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
}

export function ComparableForm({
  comparable,
  valuationId,
  onSubmit,
  onCancel,
  submitLabel = 'Salvar comparável',
}: ComparableFormProps) {
  const form = useForm<ComparableFormValues>({
    resolver: zodResolver(comparableSchema),
    defaultValues: {
      valuation_id: comparable?.valuation_id ?? valuationId ?? null,
      property_id: comparable?.property_id ?? null,
      source: comparable?.source ?? 'portal',
      address_neighborhood: comparable?.address_neighborhood ?? '',
      address_city: comparable?.address_city ?? 'Campo Grande',
      type: comparable?.type ?? null,
      total_area_m2: comparable?.total_area_m2 ?? null,
      built_area_m2: comparable?.built_area_m2 ?? null,
      bedrooms: comparable?.bedrooms ?? null,
      condition: comparable?.condition ?? null,
      value: comparable?.value,
      reference_date: comparable?.reference_date ?? '',
      source_url: comparable?.source_url ?? '',
      notes: comparable?.notes ?? '',
    },
  });

  return (
    <form
      onSubmit={form.handleSubmit(async (values) => {
        await onSubmit(values);
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fonte do comparável *" error={form.formState.errors.source?.message}>
          <Select {...form.register('source')}>
            {Object.entries(COMPARABLE_SOURCE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Valor (R$) *"
          error={form.formState.errors.value?.message}
          hint="Valor do comparável em reais. Nunca é inventado: é o valor da fonte indicada."
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="430000.00"
            {...form.register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Bairro" error={form.formState.errors.address_neighborhood?.message}>
          <Input placeholder="Centro" {...form.register('address_neighborhood')} />
        </Field>
        <Field label="Cidade" error={form.formState.errors.address_city?.message}>
          <Input placeholder="Campo Grande" {...form.register('address_city')} />
        </Field>
        <Field label="Tipo de imóvel" error={form.formState.errors.type?.message}>
          <Select
            {...form.register('type', {
              setValueAs: (value: string) => (value === '' ? null : value),
            })}
          >
            <option value="">Sem informar</option>
            {Object.entries(VALUATION_PROPERTY_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estado de conservação" error={form.formState.errors.condition?.message}>
          <Select
            {...form.register('condition', {
              setValueAs: (value: string) => (value === '' ? null : value),
            })}
          >
            <option value="">Sem informar</option>
            {Object.entries(VALUATION_PROPERTY_CONDITION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Área total (m²)" error={form.formState.errors.total_area_m2?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="80"
            {...form.register('total_area_m2', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Área construída (m²)" error={form.formState.errors.built_area_m2?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="70"
            {...form.register('built_area_m2', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Quartos" error={form.formState.errors.bedrooms?.message}>
          <Input
            type="number"
            step="1"
            min="0"
            placeholder="2"
            {...form.register('bedrooms', { valueAsNumber: true })}
          />
        </Field>
        <Field
          label="Data do dado"
          error={form.formState.errors.reference_date?.message}
          hint="Data em que o valor foi consultado ou registrado."
        >
          <Input type="date" {...form.register('reference_date')} />
        </Field>
        <Field label="URL ou referência da fonte" error={form.formState.errors.source_url?.message}>
          <Input placeholder="https://… ou referência do registro" {...form.register('source_url')} />
        </Field>
      </div>
      <Field label="Notas" error={form.formState.errors.notes?.message}>
        <Textarea placeholder="Detalhe do comparável: o que o assemelha ou o diferencia do imóvel avaliado." {...form.register('notes')} />
      </Field>
      {form.formState.errors.root && (
        <Alert variant="error">{form.formState.errors.root.message}</Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={form.formState.isSubmitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
