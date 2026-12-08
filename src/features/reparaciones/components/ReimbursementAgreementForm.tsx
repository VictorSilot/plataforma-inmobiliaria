import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { formatBRL } from '@/lib/utils';
import type { RepairOptions, RepairProject } from '../types';
import { reimbursementAgreementSchema, type ReimbursementAgreementFormValues } from '../validation';

/**
 * Formulario para crear un acuerdo de reembolso de un proyecto.
 *
 * El valor a reembolsar no puede superar el valor aprobado del gasto
 * (si el proyecto tiene uno): el servicio lo valida y la interfaz
 * muestra el tope. El destinatario es el inquilino o el propietario.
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
        <Field label="Quién recibe el reembolso" error={errors.recipient_id?.message}>
          <Select {...register('recipient_id')}>
            <option value="">Selecciona el destinatario</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Alquiler vinculado (si aplica)" error={errors.rental_contract_id?.message}>
          <Select {...register('rental_contract_id')}>
            <option value="">Sin alquiler vinculado</option>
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
              ? `Tope: valor aprobado ${formatBRL(project.approved_value)}.`
              : 'El proyecto aún no tiene valor aprobado.'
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
          label="Fecha prevista de recuperación"
          error={errors.expected_recovery_date?.message}
        >
          <Input type="date" {...register('expected_recovery_date')} />
        </Field>
      </div>
      <Field label="Condiciones del acuerdo" error={errors.terms?.message}>
        <Textarea
          {...register('terms')}
          placeholder="Ej.: reembolso en cuotas mensuales descontadas del alquiler."
        />
      </Field>
      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}
      <Button type="submit" loading={submitting} size="sm">
        Crear acuerdo de reembolso
      </Button>
    </form>
  );
}
