import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select } from '@/components/ui';
import { ACCOUNT_TYPE_LABELS } from '../types';
import { accountSchema, type AccountFormValues } from '../validation';

/** Formulario inline para crear una cuenta (caja, banco, billetera u otra). */
export function AccountForm({
  onSubmit,
  submitting,
  submitError,
}: {
  onSubmit: (values: AccountFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: { name: '', type: 'cash', bank_name: null, initial_balance: 0 },
  });

  const type = watch('type');

  return (
    <form
      onSubmit={handleSubmit((values) => {
        void onSubmit(values);
        reset();
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre de la cuenta" error={errors.name?.message}>
          <Input {...register('name')} placeholder="Caja, Banco — Cuenta corriente…" />
        </Field>
        <Field label="Tipo" error={errors.type?.message}>
          <Select {...register('type')}>
            {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {type === 'bank' && (
          <Field label="Banco" error={errors.bank_name?.message}>
            <Input {...register('bank_name')} placeholder="Nombre del banco" />
          </Field>
        )}
        <Field
          label="Saldo inicial (R$)"
          error={errors.initial_balance?.message}
          hint="Saldo de la empresa al empezar a usar el sistema. Se considera dinero propio."
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('initial_balance', { valueAsNumber: true })}
          />
        </Field>
      </div>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Crear cuenta
      </Button>
    </form>
  );
}
