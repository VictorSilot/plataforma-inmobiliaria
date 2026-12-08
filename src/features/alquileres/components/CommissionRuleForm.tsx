import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Field, Input, Select } from '@/components/ui';
import { COMMISSION_RULE_TYPE_LABELS } from '../types';
import { commissionRuleSchema, type CommissionRuleFormValues } from '../validation';

/**
 * Formulario de regla de comisión (Etapa 7).
 *
 * SIN valores por defecto: el porcentaje es obligatorio y la empresa
 * debe definirlo explícitamente al crear la regla. El piso y el techo
 * son opcionales.
 */
export function CommissionRuleForm({
  onSubmit,
  submitting,
  error,
}: {
  onSubmit: (values: CommissionRuleFormValues) => Promise<void> | void;
  submitting?: boolean;
  error?: string | null;
}) {
  const form = useForm<CommissionRuleFormValues>({
    resolver: zodResolver(commissionRuleSchema),
    defaultValues: {
      name: '',
      type: 'administration',
      percent: undefined,
      min_value: null,
      max_value: null,
      is_active: true,
    },
  });

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre de la regla" error={form.formState.errors.name?.message}>
          <Input placeholder="Ej.: Administración de alquiler" {...form.register('name')} />
        </Field>
        <Field label="Tipo" error={form.formState.errors.type?.message}>
          <Select {...form.register('type')}>
            {Object.entries(COMMISSION_RULE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Porcentaje (%)"
          hint="Obligatorio: la empresa define el porcentaje. No hay valor por defecto."
          error={form.formState.errors.percent?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            placeholder="Ej.: 10"
            {...form.register('percent', { valueAsNumber: true })}
          />
        </Field>
        <Field
          label="Piso (R$) — opcional"
          hint="Valor mínimo de la comisión, si aplica."
          error={form.formState.errors.min_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            {...form.register('min_value', {
              setValueAs: (value: string) => (value === '' ? null : Number(value)),
            })}
          />
        </Field>
        <Field
          label="Techo (R$) — opcional"
          hint="Valor máximo de la comisión, si aplica."
          error={form.formState.errors.max_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            {...form.register('max_value', {
              setValueAs: (value: string) => (value === '' ? null : Number(value)),
            })}
          />
        </Field>
        <Field label="Estado">
          <Select
            {...form.register('is_active', {
              setValueAs: (value: string) => value === 'true',
            })}
          >
            <option value="true">Activa</option>
            <option value="false">Inactiva</option>
          </Select>
        </Field>
      </div>
      <Button type="submit" loading={submitting}>
        Crear regla
      </Button>
    </form>
  );
}
