import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  Field,
  Input,
  Select,
} from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';
import type { VisitOptions, VisitWithRelations } from '../types';
import {
  combineDateTime,
  isoToDatePart,
  isoToTimePart,
  visitScheduleSchema,
  type VisitScheduleFormValues,
} from '../validation';

/**
 * Formulario de agendamiento de visita (Etapa 5).
 *
 * Regla de solapamiento: si el corredor ya tiene una visita en ese
 * horario, se muestra una ADVERTENCIA clara con las visitas en
 * conflicto y un botón para agendar de todos modos. No es un bloqueo:
 * la decisión final es de quien agenda.
 *
 * `checkOverlap` la aporta la página (consulta al servicio); el
 * formulario solo presenta el aviso y pide confirmación explícita.
 */
export function VisitForm({
  visit,
  options,
  checkOverlap,
  onSubmit,
  onCancel,
}: {
  /** Visita a editar (null al crear). */
  visit?: VisitWithRelations | null;
  options: VisitOptions;
  checkOverlap: (
    candidate: { broker_id: string; scheduled_at: string; duration_minutes: number; id?: string },
  ) => Promise<VisitWithRelations[]>;
  onSubmit: (values: VisitScheduleFormValues & { scheduled_at: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [overlaps, setOverlaps] = useState<VisitWithRelations[] | null>(null);
  /**
   * Firma de la visita cuya advertencia de solapamiento ya se confirmó
   * (corredor + fecha/hora + duración). Es un ref, no un estado: el
   * botón "Agendar de todos modos" la fija y reenvía el formulario en
   * el mismo gesto, y el estado aún no estaría actualizado. Si el
   * usuario cambia el corredor, la fecha, la hora o la duración, la
   * firma ya no coincide y la comprobación se vuelve a hacer.
   */
  const confirmedSignatureRef = useRef<string | null>(null);

  const form = useForm<VisitScheduleFormValues>({
    resolver: zodResolver(visitScheduleSchema),
    defaultValues: {
      property_id: visit?.property_id ?? options.properties[0]?.id ?? '',
      client_id: visit?.client_id ?? options.clients[0]?.id ?? '',
      broker_id: visit?.broker_id ?? options.brokers[0]?.id ?? '',
      date: visit ? isoToDatePart(visit.scheduled_at) : '',
      time: visit ? isoToTimePart(visit.scheduled_at) : '',
      duration_minutes: visit?.duration_minutes ?? 60,
      status: visit?.status ?? 'scheduled',
    },
  });

  async function handleSubmit(values: VisitScheduleFormValues) {
    setError(null);
    const scheduledAt = combineDateTime(values.date, values.time);
    const signature = `${values.broker_id}|${scheduledAt}|${values.duration_minutes}`;

    if (confirmedSignatureRef.current !== signature) {
      try {
        const conflicting = await checkOverlap({
          broker_id: values.broker_id,
          scheduled_at: scheduledAt,
          duration_minutes: values.duration_minutes,
          id: visit?.id,
        });
        if (conflicting.length > 0) {
          setOverlaps(conflicting);
          return;
        }
      } catch (checkError) {
        setError(errorMessage(checkError));
        return;
      }
    }

    try {
      await onSubmit({ ...values, scheduled_at: scheduledAt });
    } catch (submitError) {
      setError(errorMessage(submitError));
    }
  }

  const noOptions = options.properties.length === 0 || options.clients.length === 0 || options.brokers.length === 0;

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" noValidate>
      {error && <Alert variant="error">{error}</Alert>}
      {noOptions && (
        <Alert variant="warning">
          Para agendar una visita hacen falta al menos un inmueble disponible, un cliente y un
          corredor activo en la empresa. Revisa esos módulos antes de agendar.
        </Alert>
      )}

      {overlaps && overlaps.length > 0 && (
        <Alert variant="warning" title="El corredor ya tiene una visita en ese horario">
          <p>
            Estas visitas se solapan con el horario elegido. Puedes agendarla de todos modos, pero
            revisa antes si hay un conflicto real:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {overlaps.map((overlap) => (
              <li key={overlap.id}>
                {formatDateTime(overlap.scheduled_at)} · {overlap.property_title} ·{' '}
                {overlap.client_name}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setOverlaps(null);
              }}
            >
              Cambiar el horario
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const values = form.getValues();
                const scheduledAt = combineDateTime(values.date, values.time);
                confirmedSignatureRef.current = `${values.broker_id}|${scheduledAt}|${values.duration_minutes}`;
                setOverlaps(null);
                void form.handleSubmit(handleSubmit)();
              }}
            >
              Agendar de todos modos
            </Button>
          </div>
        </Alert>
      )}

      <Field label="Inmueble *" error={form.formState.errors.property_id?.message}>
        <Select {...form.register('property_id')}>
          {options.properties.map((property) => (
            <option key={property.id} value={property.id}>
              {property.code} · {property.title}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Cliente *" error={form.formState.errors.client_id?.message}>
        <Select {...form.register('client_id')}>
          {options.clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.full_name}
              {client.phone ? ` · ${client.phone}` : ''}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Corredor *" error={form.formState.errors.broker_id?.message}>
        <Select {...form.register('broker_id')}>
          {options.brokers.map((broker) => (
            <option key={broker.id} value={broker.id}>
              {broker.full_name} · CRECI {broker.creci} {broker.creci_state}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Fecha *" error={form.formState.errors.date?.message}>
          <Input type="date" {...form.register('date')} />
        </Field>
        <Field label="Hora *" error={form.formState.errors.time?.message}>
          <Input type="time" {...form.register('time')} />
        </Field>
        <Field
          label="Duración prevista (min) *"
          error={form.formState.errors.duration_minutes?.message}
        >
          <Input
            type="number"
            min={1}
            max={480}
            {...form.register('duration_minutes', { valueAsNumber: true })}
          />
        </Field>
      </div>

      {visit && (
        <Field label="Estado" error={form.formState.errors.status?.message}>
          <Select {...form.register('status')}>
            <option value="scheduled">Agendada</option>
            <option value="confirmed">Confirmada</option>
            <option value="rescheduled">Reagendada</option>
            <option value="cancelled">Cancelada</option>
            <option value="no_show">No asistió</option>
            <option value="done">Realizada</option>
          </Select>
        </Field>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting} disabled={noOptions && !visit}>
          {visit ? 'Guardar cambios' : 'Agendar visita'}
        </Button>
      </div>
    </form>
  );
}
