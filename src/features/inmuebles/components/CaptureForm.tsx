import { useEffect } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { CAPTURE_EXCLUSIVITY_LABELS } from '../types';
import { listProperties, listBrokerUsers, listOwners } from '../services/properties';
import { captureFormSchema, type CaptureFormValues } from '../services/schemas';

/**
 * Formulario de nueva captación.
 *
 * NOTA — corredor captador: la tabla `brokers` no existe hasta la Etapa 5
 * (migración 005) y `captures.broker_id` es un uuid sin FK. El selector
 * lista los usuarios de la empresa con el rol `corredor` (profiles) y
 * guarda su id en `captures.broker_id`. Cuando la Etapa 5 cree `brokers`,
 * esos valores deberán migrarse a `brokers.id`.
 */
export function CaptureForm({
  companyId,
  open,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  companyId: string;
  open: boolean;
  onClose: () => void;
  onSubmit: (values: CaptureFormValues) => void;
  isSubmitting: boolean;
}) {
  const form = useForm<CaptureFormValues>({
    // Ver PropertyFormPage: z.coerce.number() tiene entrada string y
    // salida number; el resolver se tipa con el tipo de salida.
    resolver: zodResolver(captureFormSchema) as unknown as Resolver<CaptureFormValues>,
    defaultValues: {
      property_id: '',
      broker_id: '',
      owner_id: '',
      capture_date: new Date().toISOString().slice(0, 10),
      start_date: '',
      end_date: '',
      exclusivity: 'non_exclusive',
      commission_percent: null,
      terms: '',
    },
  });

  const propertiesQuery = useQuery({
    queryKey: ['properties', companyId],
    queryFn: () => listProperties(companyId),
    enabled: open,
  });
  const brokersQuery = useQuery({
    queryKey: ['properties', companyId, 'brokers'],
    queryFn: () => listBrokerUsers(companyId),
    enabled: open,
  });
  const ownersQuery = useQuery({
    queryKey: ['contacts', companyId, 'owners'],
    queryFn: () => listOwners(companyId),
    enabled: open,
  });

  const selectedPropertyId = form.watch('property_id');
  const properties = propertiesQuery.data ?? [];

  // Al elegir el inmueble, el propietario se rellena con el del inmueble.
  useEffect(() => {
    if (!selectedPropertyId) return;
    const property = properties.find((p) => p.id === selectedPropertyId);
    if (property?.owner_id) form.setValue('owner_id', property.owner_id);
  }, [selectedPropertyId, properties, form]);

  const errors = form.formState.errors;

  return (
    <Modal open={open} title="Nueva captación" onClose={onClose}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <Field label="Inmueble *" error={errors.property_id?.message}>
          <Select {...form.register('property_id')}>
            <option value="">Selecciona el inmueble…</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.code} — {property.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Corredor captador *"
          hint="Usuarios de la empresa con el rol corredor. La tabla de corredores (brokers) llega en la Etapa 5."
          error={errors.broker_id?.message}
        >
          <Select {...form.register('broker_id')}>
            <option value="">Selecciona el corredor…</option>
            {(brokersQuery.data ?? []).map((broker) => (
              <option key={broker.id} value={broker.id}>
                {broker.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Propietario que autoriza *"
          hint="El inmueble debe tener propietario registrado para crear la captación."
          error={errors.owner_id?.message}
        >
          <Select {...form.register('owner_id')}>
            <option value="">Selecciona el propietario…</option>
            {(ownersQuery.data ?? []).map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Fecha de captación *" error={errors.capture_date?.message}>
            <Input type="date" {...form.register('capture_date')} />
          </Field>
          <Field label="Vigencia desde">
            <Input type="date" {...form.register('start_date')} />
          </Field>
          <Field label="Vigencia hasta" error={errors.end_date?.message}>
            <Input type="date" {...form.register('end_date')} />
          </Field>
        </div>
        <Field label="Exclusividad">
          <Select {...form.register('exclusivity')}>
            {Object.entries(CAPTURE_EXCLUSIVITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Comisión pactada (%)"
          hint="Sin valor por defecto: la define la empresa por captación. Vacío = no pactada todavía."
          error={errors.commission_percent?.message}
        >
          <Input
            type="number"
            min={0}
            max={100}
            step="0.01"
            placeholder="Sin pactar"
            {...form.register('commission_percent')}
          />
        </Field>
        <Field label="Términos de la captación">
          <Textarea {...form.register('terms')} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Crear captación
          </Button>
        </div>
      </form>
    </Modal>
  );
}
