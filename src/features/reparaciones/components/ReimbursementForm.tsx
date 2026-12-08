import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import type { ReimbursementAgreementWithRelations } from '../types';
import { reimbursementSchema, type ReimbursementFormValues } from '../validation';

/**
 * Formulario para registrar un reembolso parcial contra un acuerdo
 * activo. El monto nunca puede superar el saldo pendiente: el
 * servicio lo bloquea y la interfaz muestra el tope antes de enviar.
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
        label={`Valor del reembolso a ${agreement.recipient_name ?? 'el destinatario'} (R$)`}
        hint={`Saldo pendiente: ${formatBRL(agreement.balance_value)}. No se puede reembolsar más que el saldo.`}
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
