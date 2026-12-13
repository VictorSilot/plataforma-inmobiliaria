import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import type { RepairOptions, RepairProject } from '../types';
import { reimbursementAgreementSchema, type ReimbursementAgreementFormValues } from '../validation';

/**
 * Formulário para criar um acordo de reembolso de um projeto.
 *
 * O valor a reembolsar não pode ultrapassar o valor aprovado do gasto
 * (se o projeto tem um): o serviço o valida e a interface
 * mostra o limite. O destinatário é o locatário ou o proprietário.
 */
export function ReimbursementAgreementForm({
  project,
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  project: RepairProject;
  options: RepairOptions;
  onSubmit: (values: ReimbursementAgreementFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReimbursementAgreementFormValues>({
    resolver: zodResolver(reimbursementAgreementSchema),
    defaultValues: {
      rental_contract_id: project.rental_contract_id,
      recipient_id: '',
      invested_value:
        project.approved_value ?? project.actual_value ?? project.estimated_value ?? 0,
      expected_recovery_date: null,
      terms: null,
    },
  });

  const rentalsForProject = options.rentals.filter(
    (rental) => rental.property_id === project.property_id,
  );

  return (
    <form
      onSubmit={handleSubmit((values) => {
        void onSubmit(values);
        reset();
      })}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quem recebe o reembolso" error={errors.recipient_id?.message}>
          <Select {...register('recipient_id')}>
            <option value="">Selecione o destinatário</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Locação vinculada (se aplicável)" error={errors.rental_contract_id?.message}>
          <Select {...register('rental_contract_id')}>
            <option value="">Sem locação vinculada</option>
            {rentalsForProject.map((rental) => (
              <option key={rental.id} value={rental.id}>
                {rental.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Valor a reembolsar (R$)"
          hint={
            project.approved_value !== null
              ? `Limite: valor aprovado ${formatBRL(project.approved_value)}.`
              : 'O projeto ainda não tem valor aprovado.'
          }
          error={errors.invested_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('invested_value', { valueAsNumber: true })}
          />
        </Field>
        <Field
          label="Data prevista de recuperação"
          error={errors.expected_recovery_date?.message}
        >
          <Input type="date" {...register('expected_recovery_date')} />
        </Field>
      </div>
      <Field label="Condições do acordo" error={errors.terms?.message}>
        <Textarea
          {...register('terms')}
          placeholder="Ex.: reembolso em parcelas mensais descontadas da locação."
        />
      </Field>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Criar acordo de reembolso
      </Button>
    </form>
  );
}
