import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Field, Input, Select } from '@/components/ui';
import { COMMISSION_RULE_TYPE_LABELS } from '../types';
import { commissionRuleSchema, type CommissionRuleFormValues } from '../validation';

/**
 * Formulário de regra de comissão (Etapa 7).
 *
 * SEM valores padrão: a porcentagem é obrigatória e a empresa
 * deve defini-la explicitamente ao criar a regra. O piso e o teto
 * são opcionais.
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
        <Field label="Nome da regra" error={form.formState.errors.name?.message}>
          <Input placeholder="Ex.: Administração de locação" {...form.register('name')} />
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
          label="Porcentagem (%)"
          hint="Obrigatório: a empresa define a porcentagem. Não há valor padrão."
          error={form.formState.errors.percent?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            placeholder="Ex.: 10"
            {...form.register('percent', { valueAsNumber: true })}
          />
        </Field>
        <Field
          label="Piso (R$) — opcional"
          hint="Valor mínimo da comissão, se aplicável."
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
          label="Teto (R$) — opcional"
          hint="Valor máximo da comissão, se aplicável."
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
            <option value="true">Ativa</option>
            <option value="false">Inativa</option>
          </Select>
        </Field>
      </div>
      <Button type="submit" loading={submitting}>
        Criar regra
      </Button>
    </form>
  );
}
