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
 * Formulário de registro de pagamento (Etapa 7).
 *
 * O pagamento é registrado MANUALMENTE com seu comprovante: a plataforma não
 * processa pagamentos bancários. A multa e os juros são calculados SÓ com
 * a regra de mora do próprio contrato; se o contrato não tiver regra,
 * mostra-se "sem regra de mora configurada" e nada é calculado.
 *
 * Duplicidade: se já existir um pagamento com a mesma locação, valor e data,
 * o serviço o rejeita e o formulário mostra o aviso com a
 * opção de confirmar que não é uma duplicidade.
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
      const message = error instanceof Error ? error.message : 'Não foi possível registrar o pagamento.';
      if (message.startsWith('Já existe um pagamento')) {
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
        <Alert variant="warning" title="Possível pagamento duplicado">
          Já existe um pagamento com a mesma locação, valor e data. Se você tiver certeza de que não é uma
          duplicidade (por exemplo, dois pagamentos iguais no mesmo dia), clique novamente em
          «Registrar pagamento» para confirmá-lo. A confirmação fica registrada no pagamento.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor do pagamento (R$)" error={form.formState.errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            {...form.register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Data de pagamento" error={form.formState.errors.paid_at?.message}>
          <Input type="date" {...form.register('paid_at')} />
        </Field>
        <Field label="Método de pagamento" error={form.formState.errors.payment_method?.message}>
          <Select {...form.register('payment_method')}>
            <option value="">Selecione…</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Desconto autorizado (R$)"
          hint="Desconto que se aplica a esta cobrança, se a empresa o autorizou."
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

      <Field label="Referência / comprovante" error={form.formState.errors.reference?.message}>
        <Input
          placeholder="N.º do comprovante, PIX, referência bancária…"
          {...form.register('reference')}
        />
      </Field>

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
        <p className="font-semibold text-slate-900">Resumo da cobrança</p>
        <dl className="mt-2 space-y-1 text-slate-700">
          <div className="flex justify-between">
            <dt>Valor original do aluguel</dt>
            <dd>{formatBRL(charge.expected_value)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Vencimento</dt>
            <dd>
              {charge.due_date} · {preview.late.daysLate > 0 ? `${preview.late.daysLate} dia(s) de atraso` : 'em dia'}
            </dd>
          </div>
          {hasLateRule ? (
            <>
              <div className="flex justify-between">
                <dt>Multa aplicada</dt>
                <dd>{formatBRL(preview.late.fineValue)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Juros aplicados</dt>
                <dd>{formatBRL(preview.late.interestValue)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <dt>Multa / juros</dt>
              <dd className="font-medium text-amber-700">Sem regra de mora configurada</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>Total a pagar</dt>
            <dd className="font-medium">{formatBRL(preview.totalDue)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Saldo pendente após este pagamento</dt>
            <dd className="font-medium">{formatBRL(preview.pendingAfter)}</dd>
          </div>
        </dl>
      </div>

      <Button type="submit" loading={form.formState.isSubmitting}>
        {duplicateWarning ? 'Confirmar e registrar pagamento' : 'Registrar pagamento'}
      </Button>
    </form>
  );
}
