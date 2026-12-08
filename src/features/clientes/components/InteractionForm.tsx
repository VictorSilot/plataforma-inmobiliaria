import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import { errorMessage } from '@/lib/utils';
import { useAddInteraction } from '../hooks';
import type { FollowUpDays } from '../services/interactions';
import { INTERACTION_CHANNEL_LABELS, INTERACTION_TYPE_LABELS } from '../types';
import type { InteractionChannel, InteractionType } from '../types';

const interactionSchema = z.object({
  type: z.enum(['call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'other']),
  channel: z.string().optional(),
  subject: z.string().optional(),
  notes: z.string().trim().min(1, 'Describe la interacción.'),
  occurred_at: z.string().optional(),
  next_contact_in_days: z.enum(['none', '30', '60', '90']),
  next_contact_reason: z.string().optional(),
});

type InteractionFormValues = z.infer<typeof interactionSchema>;

export function InteractionForm({ companyId, contactId }: { companyId: string; contactId: string }) {
  const addMutation = useAddInteraction(companyId, contactId);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<InteractionFormValues>({
    resolver: zodResolver(interactionSchema),
    defaultValues: { type: 'call', next_contact_in_days: 'none' },
  });

  const wantsFollowUp = watch('next_contact_in_days') !== 'none';

  const onSubmit = async (values: InteractionFormValues) => {
    try {
      await addMutation.mutateAsync({
        type: values.type as InteractionType,
        channel: (values.channel || undefined) as InteractionChannel | undefined,
        subject: values.subject,
        notes: values.notes,
        occurredAt: values.occurred_at
          ? new Date(values.occurred_at).toISOString()
          : undefined,
        nextContactInDays:
          values.next_contact_in_days === 'none'
            ? null
            : (Number(values.next_contact_in_days) as FollowUpDays),
        nextContactReason: values.next_contact_reason,
      });
      reset({ type: 'call', next_contact_in_days: 'none' });
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      {addMutation.error && <Alert variant="error">{errorMessage(addMutation.error)}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo *" error={errors.type?.message}>
          <Select {...register('type')}>
            {(Object.keys(INTERACTION_TYPE_LABELS) as InteractionType[]).map((type) => (
              <option key={type} value={type}>
                {INTERACTION_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Canal" error={errors.channel?.message}>
          <Select {...register('channel')}>
            <option value="">Sin canal</option>
            {(Object.keys(INTERACTION_CHANNEL_LABELS) as InteractionChannel[]).map((channel) => (
              <option key={channel} value={channel}>
                {INTERACTION_CHANNEL_LABELS[channel]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Asunto" error={errors.subject?.message}>
          <Input {...register('subject')} placeholder="p. ej. Llamada sobre la tasación" />
        </Field>
        <Field label="Fecha y hora" error={errors.occurred_at?.message}>
          <Input type="datetime-local" {...register('occurred_at')} />
        </Field>
      </div>
      <Field label="Contenido *" error={errors.notes?.message}>
        <Textarea {...register('notes')} placeholder="Qué se habló, qué se acordó…" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Próximo contacto">
          <Select {...register('next_contact_in_days')}>
            <option value="none">Sin seguimiento</option>
            <option value="30">En 30 días</option>
            <option value="60">En 60 días</option>
            <option value="90">En 90 días</option>
          </Select>
        </Field>
        {wantsFollowUp && (
          <Field label="Motivo del próximo contacto" error={errors.next_contact_reason?.message}>
            <Input {...register('next_contact_reason')} placeholder="p. ej. Llamar para la visita" />
          </Field>
        )}
      </div>
      <Button type="submit" loading={isSubmitting} size="sm">
        Registrar interacción
      </Button>
    </form>
  );
}
