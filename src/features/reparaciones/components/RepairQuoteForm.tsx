import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { RepairOptions } from '../types';
import { repairQuoteSchema, type RepairQuoteFormValues } from '../validation';

/**
 * Formulário inline para adicionar um orçamento ao projeto.
 * O documento (PDF ou foto) é opcional; se o envio ao Storage
 * falha, o orçamento é salvo com o caminho "pendiente/<arquivo>".
 */
export function RepairQuoteForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: RepairOptions;
  onSubmit: (values: RepairQuoteFormValues, documentFile: File | null) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RepairQuoteFormValues>({
    resolver: zodResolver(repairQuoteSchema),
    defaultValues: {
      supplier_id: null,
      value: 0,
      valid_until: null,
      notes: null,
    },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => {
        const fileInput = document.getElementById(
          'repair-quote-document',
        ) as HTMLInputElement | null;
        const file = fileInput?.files?.[0] ?? null;
        void onSubmit(values, file);
        reset();
        if (fileInput) fileInput.value = '';
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fornecedor" error={errors.supplier_id?.message}>
          <Select {...register('supplier_id')}>
            <option value="">Sem fornecedor vinculado</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Valor do orçamento (R$)" error={errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('value', { valueAsNumber: true })}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Válido até" error={errors.valid_until?.message}>
          <Input type="date" {...register('valid_until')} />
        </Field>
        <Field label="Documento (PDF ou foto do orçamento)">
          <Input id="repair-quote-document" type="file" accept=".pdf,image/*" />
        </Field>
      </div>
      <Field label="Notas" error={errors.notes?.message}>
        <Textarea {...register('notes')} placeholder="Condições do orçamento, prazo, etc." />
      </Field>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Adicionar orçamento
      </Button>
    </form>
  );
}
