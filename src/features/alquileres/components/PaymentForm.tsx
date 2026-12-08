import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Field, Input, Select } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import { computeChargeTotalDue, computeLateCharges } from '../services/money';
import { registerPayment, type RegisterPaymentResult } from '../services/payments';
import { PAYMENT_METHOD_LABELS, type RentCharge, type RentalContract } from '../types';
import { paymentSchema, type PaymentFormValues } from '../validation';

/**
 * Formulario de registro de pago (Etapa 7).
 *
 * El pago se registra MANUALMENTE con su comprobante: la plataforma no
 * procesa pagos bancarios. La multa y el interés se calculan SOLO con
 * la regla de mora del propio contrato; si el contrato no tiene regla,
 * se muestra "sin regla de mora configurada" y no se calcula nada.
 *
 * Duplicado: si ya existe un pago con el mismo alquiler, valor y fecha,
 * el servicio lo rechaza y el formulario muestra la advertencia con la
 * opción de confirmar que no es un duplicado.
 */
export function PaymentForm({
  companyId,
  charge,
  rental,
  receivedBy,
  onRegistered,
}: {
  companyId: string;
  charge: RentCharge;
  rental: RentalContract;
  receivedBy: string | null;
  onRegistered: (result: RegisterPaymentResult) => void;
}) {
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      rent_charge_id: charge.id,
      value: 0,
      paid_at: new Date().toISOString().slice(0, 10),
      payment_method: 'pix',
      reference: '',
      discount_value: 0,
      duplicate_confirmed: false,
    },
  });

  const watchedValue = form.watch('value');
  const watchedPaidAt = form.watch('paid_at');
  const watchedDiscount = form.watch('discount_value');

  const preview = useMemo(() => {
    const late = computeLateCharges(charge.expected_value, charge.due_date, watchedPaidAt, {
      finePercent: rental.fine_percent,
      interestPercentMonthly: rental.interest_percent_monthly,
    });
    const totalDue = computeChargeTotalDue({
      expectedValue: charge.expected_value,
      fineValue: charge.fine_value + late.fineValue,
      interestValue: charge.interest_value + late.interestValue,
      correctionValue: charge.correction_value,
      discountValue: charge.discount_value + (watchedDiscount ?? 0),
      paidValue: charge.paid_value,
    });
    const pendingAfter = Math.max(0, totalDue - charge.paid_value - (watchedValue || 0));
    return { late, totalDue, pendingAfter };
  }, [charge, rental, watchedPaidAt, watchedValue, watchedDiscount]);

  async function onSubmit(values: PaymentFormValues) {
    setSubmitError(null);
    try {
      const result = await registerPayment(companyId, charge, rental, values, receivedBy);
      onRegistered(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo registrar el pago.';
      if (message.startsWith('Ya existe un pago')) {
        setDuplicateWarning(true);
        form.setValue('duplicate_confirmed', true);
      } else {
        setSubmitError(message);
      }
    }
  }

  const hasLateRule = rental.fine_percent !== null || rental.interest_percent_monthly !== null;

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {submitError && <Alert variant="error">{submitError}</Alert>}
      {duplicateWarning && (
        <Alert variant="warning" title="Posible pago duplicado">
          Ya existe un pago con el mismo alquiler, valor y fecha. Si estás seguro de que no es un
          duplicado (por ejemplo, dos pagos iguales en el mismo día), vuelve a pulsar
          «Registrar pago» para confirmarlo. La confirmación queda registrada en el pago.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor del pago (R$)" error={form.formState.errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            {...form.register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Fecha de pago" error={form.formState.errors.paid_at?.message}>
          <Input type="date" {...form.register('paid_at')} />
        </Field>
        <Field label="Método de pago" error={form.formState.errors.payment_method?.message}>
          <Select {...form.register('payment_method')}>
            <option value="">Selecciona…</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Descuento autorizado (R$)"
          hint="Descuento que se aplica a este cargo, si lo autorizó la empresa."
          error={form.formState.errors.discount_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            {...form.register('discount_value', { valueAsNumber: true })}
          />
        </Field>
      </div>

      <Field label="Referencia / comprobante" error={form.formState.errors.reference?.message}>
        <Input
          placeholder="N.º de comprobante, PIX, referencia bancaria…"
          {...form.register('reference')}
        />
      </Field>

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
        <p className="font-semibold text-slate-900">Resumen del cargo</p>
        <dl className="mt-2 space-y-1 text-slate-700">
          <div className="flex justify-between">
            <dt>Valor original del alquiler</dt>
            <dd>{formatBRL(charge.expected_value)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Vencimiento</dt>
            <dd>
              {charge.due_date} · {preview.late.daysLate > 0 ? `${preview.late.daysLate} día(s) de atraso` : 'a tiempo'}
            </dd>
          </div>
          {hasLateRule ? (
            <>
              <div className="flex justify-between">
                <dt>Multa aplicada</dt>
                <dd>{formatBRL(preview.late.fineValue)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Interés aplicado</dt>
                <dd>{formatBRL(preview.late.interestValue)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <dt>Multa / interés</dt>
              <dd className="font-medium text-amber-700">Sin regla de mora configurada</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>Total a pagar</dt>
            <dd className="font-medium">{formatBRL(preview.totalDue)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Saldo pendiente tras este pago</dt>
            <dd className="font-medium">{formatBRL(preview.pendingAfter)}</dd>
          </div>
        </dl>
      </div>

      <Button type="submit" loading={form.formState.isSubmitting}>
        {duplicateWarning ? 'Confirmar y registrar pago' : 'Registrar pago'}
      </Button>
    </form>
  );
}
