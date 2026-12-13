import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { RepairOptions } from '../types';
import { repairProjectSchema, type RepairProjectFormValues } from '../validation';

/**
 * Formulário de criação de uma reparação ou investimento (Etapa 9).
 *
 * A classificação é explícita: reparação ou investimento/melhoria. O
 * valor estimado é o investimento inicial prevista; o valor da
 * locação do imóvel (se tiver) não é usado aqui e nunca é
 * confundido com o investimento.
 */
export function RepairForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: RepairOptions;
  onSubmit: (values: RepairProjectFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RepairProjectFormValues>({
    resolver: zodResolver(repairProjectSchema),
    defaultValues: {
      property_id: '',
      owner_id: null,
      rental_contract_id: null,
      title: '',
      description: null,
      kind: 'repair',
      estimated_value: null,
      start_date: null,
      end_date: null,
    },
  });

  const propertyId = watch('property_id');
  const rentalsForProperty = options.rentals.filter((rental) => rental.property_id === propertyId);
  const property = options.properties.find((p) => p.id === propertyId);

  return (
    <form onSubmit={handleSubmit((values) => void onSubmit(values))} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Imóvel" error={errors.property_id?.message}>
          <Select {...register('property_id')}>
            <option value="">Selecione o imóvel</option>
            {options.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Proprietário (quem autoriza / paga)" error={errors.owner_id?.message}>
          <Select {...register('owner_id')}>
            <option value="">Sem proprietário vinculado</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {property && (
        <p className="text-xs text-slate-500">
          Imóvel: {property.code} · {property.title}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Locação vinculada (se aplicável)" error={errors.rental_contract_id?.message}>
          <Select
            {...register('rental_contract_id')}
            disabled={!propertyId || rentalsForProperty.length === 0}
          >
            <option value="">
              {propertyId
                ? rentalsForProperty.length > 0
                  ? 'Sem locação vinculada'
                  : 'Este imóvel não tem locações'
                : 'Primeiro selecione o imóvel'}
            </option>
            {rentalsForProperty.map((rental) => (
              <option key={rental.id} value={rental.id}>
                {rental.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Classificação" error={errors.kind?.message}>
          <Select {...register('kind')}>
            <option value="repair">Reparação</option>
            <option value="investment">Investimento / melhoria</option>
          </Select>
        </Field>
      </div>

      <Field label="Título" error={errors.title?.message}>
        <Input {...register('title')} placeholder="Ex.: Reparação do teto do banheiro" />
      </Field>

      <Field label="Descrição" error={errors.description?.message}>
        <Textarea
          {...register('description')}
          placeholder="O que será reparado ou melhorado e por quê."
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Valor estimado (investimento inicial)"
          hint="Sem valor padrão: a empresa o estima."
          error={errors.estimated_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('estimated_value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Data de início" error={errors.start_date?.message}>
          <Input type="date" {...register('start_date')} />
        </Field>
        <Field label="Data de término" error={errors.end_date?.message}>
          <Input type="date" {...register('end_date')} />
        </Field>
      </div>

      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" loading={submitting}>
          Criar reparação
        </Button>
        <span className="text-xs text-slate-500">
          O valor estimado não é o valor da locação: são conceitos distintos.
        </span>
      </div>
    </form>
  );
}
