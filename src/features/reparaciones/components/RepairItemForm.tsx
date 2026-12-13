import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select } from '@/components/ui';
import type { RepairOptions } from '../types';
import { repairItemSchema, type RepairItemFormValues } from '../validation';

/** Formulário inline para adicionar um item ao projeto. */
export function RepairItemForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: RepairOptions;
  onSubmit: (values: RepairItemFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RepairItemFormValues>({
    resolver: zodResolver(repairItemSchema),
    defaultValues: {
      description: '',
      quantity: 1,
      unit_value: null,
      supplier_id: null,
    },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => {
        void onSubmit(values);
        reset();
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Descrição do item" error={errors.description?.message}>
          <Input {...register('description')} placeholder="Ex.: Pintura da sala" />
        </Field>
        <Field label="Fornecedor (se aplicável)" error={errors.supplier_id?.message}>
          <Select {...register('supplier_id')}>
            <option value="">Sem fornecedor vinculado</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quantidade" error={errors.quantity?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            {...register('quantity', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Valor unitário (R$)" error={errors.unit_value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('unit_value', { valueAsNumber: true })}
          />
        </Field>
      </div>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Adicionar item
      </Button>
    </form>
  );
}
