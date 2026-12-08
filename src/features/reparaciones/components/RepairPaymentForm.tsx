import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select } from '@/components/ui';
import { PAYMENT_METHOD_LABELS } from '@/features/alquileres/types';
import { repairPaymentSchema, type RepairPaymentFormValues } from '../validation';

/**
 * Formulario inline para registrar un pago manual de reparación.
 * La plataforma NUNCA simula ni ejecuta un pago: esto es solo el
 * registro de un pago ya realizado. El comprobante (foto o PDF) es
 * opcional; si la subida a Storage falla, se guarda como
 * "pendiente/<archivo>".
 */
export function RepairPaymentForm({
  onSubmit,
  submitting,
  submitError,
}: {
  onSubmit: (values: RepairPaymentFormValues, receiptFile: File | null) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RepairPaymentFormValues>({
    resolver: zodResolver(repairPaymentSchema),
    defaultValues: {
      paid_at: new Date().toISOString().slice(0, 10),
      value: 0,
      payment_method: null,
    },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => {
        const fileInput = document.getElementById(
          'repair-payment-receipt',
        ) as HTMLInputElement | null;
        const file = fileInput?.files?.[0] ?? null;
        void onSubmit(values, file);
        reset();
        if (fileInput) fileInput.value = '';
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Fecha de pago" error={errors.paid_at?.message}>
          <Input type="date" {...register('paid_at')} />
        </Field>
        <Field label="Valor pagado (R$)" error={errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Método de pago" error={errors.payment_method?.message}>
          <Select {...register('payment_method')}>
            <option value="">Sin informar</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Comprobante (foto o PDF del pago)">
        <Input id="repair-payment-receipt" type="file" accept=".pdf,image/*" />
      </Field>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Registrar pago
      </Button>
      <p className="text-xs text-slate-500">
        Esto registra un pago ya realizado; no ejecuta ni simula ningún pago.
      </p>
    </form>
  );
}
