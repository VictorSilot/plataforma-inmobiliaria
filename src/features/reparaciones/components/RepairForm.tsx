import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { RepairOptions } from '../types';
import { repairProjectSchema, type RepairProjectFormValues } from '../validation';

/**
 * Formulario de alta de una reparación o inversión (Etapa 9).
 *
 * La clasificación es explícita: reparación o inversión/mejora. El
 * valor estimado es la inversión inicial prevista; el valor del
 * alquiler del inmueble (si lo tiene) no se usa aquí y nunca se
 * confunde con la inversión.
 */
export function RepairForm({
  options,
  onSubmit,
  submitting,
  submitError,
}: {
  options: RepairOptions;
  onSubmit: (values: RepairProjectFormValues) => void | Promise<void>;
  submitting: boolean;
  submitError: string | null;
}) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RepairProjectFormValues>({
    resolver: zodResolver(repairProjectSchema),
    defaultValues: {
      property_id: '',
      owner_id: null,
      rental_contract_id: null,
      title: '',
      description: null,
      kind: 'repair',
      estimated_value: null,
      start_date: null,
      end_date: null,
    },
  });

  const propertyId = watch('property_id');
  const rentalsForProperty = options.rentals.filter((rental) => rental.property_id === propertyId);
  const property = options.properties.find((p) => p.id === propertyId);

  return (
    <form onSubmit={handleSubmit((values) => void onSubmit(values))} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Inmueble" error={errors.property_id?.message}>
          <Select {...register('property_id')}>
            <option value="">Selecciona el inmueble</option>
            {options.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Propietario (quien autoriza / paga)" error={errors.owner_id?.message}>
          <Select {...register('owner_id')}>
            <option value="">Sin propietario vinculado</option>
            {options.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {property && (
        <p className="text-xs text-slate-500">
          Inmueble: {property.code} · {property.title}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Alquiler vinculado (si aplica)" error={errors.rental_contract_id?.message}>
          <Select
            {...register('rental_contract_id')}
            disabled={!propertyId || rentalsForProperty.length === 0}
          >
            <option value="">
              {propertyId
                ? rentalsForProperty.length > 0
                  ? 'Sin alquiler vinculado'
                  : 'Este inmueble no tiene alquileres'
                : 'Primero selecciona el inmueble'}
            </option>
            {rentalsForProperty.map((rental) => (
              <option key={rental.id} value={rental.id}>
                {rental.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Clasificación" error={errors.kind?.message}>
          <Select {...register('kind')}>
            <option value="repair">Reparación</option>
            <option value="investment">Inversión / mejora</option>
          </Select>
        </Field>
      </div>

      <Field label="Título" error={errors.title?.message}>
        <Input {...register('title')} placeholder="Ej.: Reparación del techo del baño" />
      </Field>

      <Field label="Descripción" error={errors.description?.message}>
        <Textarea
          {...register('description')}
          placeholder="Qué se va a reparar o mejorar y por qué."
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Valor estimado (inversión inicial)"
          hint="Sin valor por defecto: lo estima la empresa."
          error={errors.estimated_value?.message}
        >
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            {...register('estimated_value', { valueAsNumber: true })}
          />
        </Field>
        <Field label="Fecha de inicio" error={errors.start_date?.message}>
          <Input type="date" {...register('start_date')} />
        </Field>
        <Field label="Fecha de fin" error={errors.end_date?.message}>
          <Input type="date" {...register('end_date')} />
        </Field>
      </div>

      {submitError && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {submitError}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" loading={submitting}>
          Crear reparación
        </Button>
        <span className="text-xs text-slate-500">
          El valor estimado no es el valor del alquiler: son conceptos distintos.
        </span>
      </div>
    </form>
  );
}
