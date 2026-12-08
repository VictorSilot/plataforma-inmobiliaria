import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import {
  FINANCIAL_STATUS_LABELS,
  MONEY_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  type FinanceOptions,
} from '../types';
import { financialTransactionSchema, type FinancialTransactionFormValues } from '../validation';

/**
 * Formulario para registrar un movimiento financiero manual.
 * La plataforma NUNCA simula ni ejecuta un pago o una transferencia:
 * esto es solo el registro de un movimiento ya realizado. Un
 * movimiento pagado necesita su fecha de pago; uno pendiente es una
 * cuenta por cobrar/pagar y no mueve el saldo de caja hasta que se
 * marca como pagado.
 *
 * El dinero de terceros (p. ej. un cobro de alquiler) se distingue
 * siempre del dinero propio: la conciliación (ver
 * services/reconciliation.ts) crea esos movimientos con
 * money_type = 'third_party' y nunca como ingreso propio.
 */
export function TransactionForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: FinanceOptions;
  onSubmit: (values: FinancialTransactionFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FinancialTransactionFormValues>({
    resolver: zodResolver(financialTransactionSchema),
    defaultValues: {
      account_id: '',
      category_id: null,
      transaction_type: 'expense',
      money_type: 'own',
      description: '',
      value: 0,
      due_date: null,
      paid_at: null,
      status: 'pending',
      contact_id: null,
    },
  });

  const status = watch('status');
  const transactionType = watch('transaction_type');

  return (
    <form onSubmit={handleSubmit((values) => void onSubmit(values))} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cuenta" error={errors.account_id?.message}>
          <Select {...register('account_id')}>
            <option value="">Selecciona la cuenta</option>
            {options.accounts
              .filter((account) => account.is_active)
              .map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Categoría" error={errors.category_id?.message}>
          <Select {...register('category_id')}>
            <option value="">Sin categoría</option>
            {options.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tipo de movimiento" error={errors.transaction_type?.message}>
          <Select {...register('transaction_type')}>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Dinero" error={errors.money_type?.message}>
          <Select {...register('money_type')}>
            {Object.entries(MONEY_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Valor (R$)" error={errors.value?.message}>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Estado" error={errors.status?.message}>
          <Select {...register('status')}>
            {Object.entries(FINANCIAL_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vencimiento" error={errors.due_date?.message}>
          <Input type="date" {...register('due_date')} />
        </Field>
        <Field
          label="Fecha de pago"
          error={errors.paid_at?.message}
          hint={status === 'paid' ? 'Obligatoria para un movimiento pagado.' : undefined}
        >
          <Input type="date" {...register('paid_at')} />
        </Field>
        <Field label="Contraparte" error={errors.contact_id?.message}>
          <Select {...register('contact_id')}>
            <option value="">Sin contraparte</option>
            {options.contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.full_name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Descripción" error={errors.description?.message}>
        <Textarea {...register('description')} placeholder="Qué es este movimiento" />
      </Field>
      {transactionType === 'receivable' && (
        <p className="text-xs text-slate-500">
          Una cuenta por cobrar de dinero de terceros (por ejemplo, un alquiler) no es ingreso
          propio: es dinero del propietario o del cliente en tránsito.
        </p>
      )}
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting}>
        Registrar movimiento
      </Button>
      <p className="text-xs text-slate-500">
        Esto registra un movimiento ya realizado; no ejecuta ni simula ningún pago o transferencia.
      </p>
    </form>
  );
}
