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
 * Formulário de agendamento de visita (Etapa 5).
 *
 * Regra de sobreposição: se o corretor já tiver uma visita nesse
 * horário, é exibido um AVISO claro com as visitas em
 * conflito e um botão para agendar mesmo assim. Não é um bloqueio:
 * a decisão final é de quem agenda.
 *
 * `checkOverlap` é fornecida pela página (consulta ao serviço); o
 * formulário só apresenta o aviso e pede confirmação explícita.
 */
export function VisitForm({
  visit,
  options,
  checkOverlap,
  onSubmit,
  onCancel,
}: {
  /** Visita a editar (null ao criar). */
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
   * Assinatura da visita cujo aviso de sobreposição já foi confirmado
   * (corretor + data/hora + duração). É um ref, não um estado: o
   * botão "Agendar mesmo assim" a fixa e reenvia o formulário no
   * mesmo gesto, e o estado ainda não estaria atualizado. Se o
   * usuário mudar o corretor, a data, a hora ou a duração, a
   * assinatura não coincide mais e a verificação é feita novamente.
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
          Para agendar uma visita são necessários pelo menos um imóvel disponível, um cliente e um
          corretor ativo na empresa. Verifique esses módulos antes de agendar.
        </Alert>
      )}

      {overlaps && overlaps.length > 0 && (
        <Alert variant="warning" title="O corretor já tem uma visita nesse horário">
          <p>
            Estas visitas se sobrepõem ao horário escolhido. Você pode agendá-la mesmo assim, mas
            verifique antes se há um conflito real:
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
              Mudar o horário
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
              Agendar mesmo assim
            </Button>
          </div>
        </Alert>
      )}

      <Field label="Imóvel *" error={form.formState.errors.property_id?.message}>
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

      <Field label="Corretor *" error={form.formState.errors.broker_id?.message}>
        <Select {...form.register('broker_id')}>
          {options.brokers.map((broker) => (
            <option key={broker.id} value={broker.id}>
              {broker.full_name} · CRECI {broker.creci} {broker.creci_state}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Data *" error={form.formState.errors.date?.message}>
          <Input type="date" {...form.register('date')} />
        </Field>
        <Field label="Hora *" error={form.formState.errors.time?.message}>
          <Input type="time" {...form.register('time')} />
        </Field>
        <Field
          label="Duração prevista (min) *"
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
        <Field label="Status" error={form.formState.errors.status?.message}>
          <Select {...form.register('status')}>
            <option value="scheduled">Agendada</option>
            <option value="confirmed">Confirmada</option>
            <option value="rescheduled">Reagendada</option>
            <option value="cancelled">Cancelada</option>
            <option value="no_show">Não compareceu</option>
            <option value="done">Realizada</option>
          </Select>
        </Field>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting} disabled={noOptions && !visit}>
          {visit ? 'Salvar alterações' : 'Agendar visita'}
        </Button>
      </div>
    </form>
  );
}
