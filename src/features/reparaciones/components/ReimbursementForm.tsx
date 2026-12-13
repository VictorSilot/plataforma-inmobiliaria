import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import type { ReimbursementAgreementWithRelations } from '../types';
import { reimbursementSchema, type ReimbursementFormValues } from '../validation';

/**
 * Formulário para registrar um reembolso parcial contra um acordo
 * ativo. O valor nunca pode ultrapassar o saldo pendente: o
 * serviço o bloqueia e a interface mostra o limite antes de enviar.
 */
export function ReimbursementForm({
  agreement,
  onSubmit,
  submitting,
  submitError,
}: {
  agreement: ReimbursementAgreementWithRelations;
  onSubmit: (values: ReimbursementFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReimbursementFormValues>({
    resolver: zodResolver(reimbursementSchema),
    defaultValues: { amount: 0 },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => {
        void onSubmit(values);
        reset();
      })}
      className="space-y-3"
    >
      <Field
        label={`Valor do reembolso para ${agreement.recipient_name ?? 'o destinatário'} (R$)`}
        hint={`Saldo pendente: ${formatBRL(agreement.balance_value)}. Não é possível reembolsar mais que o saldo.`}
        error={errors.amount?.message}
      >
        <Input
          type="number"
          step="0.01"
          min="0"
          max={agreement.balance_value}
          placeholder="0,00"
          {...register('amount', { valueAsNumber: true })}
        />
      </Field>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Registrar reembolso
      </Button>
    </form>
  );
}
