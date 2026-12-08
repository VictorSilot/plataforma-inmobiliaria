import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import { errorMessage, formatBRL } from '@/lib/utils';
import { VISIT_INTEREST_LABELS, VISIT_OUTCOME_LABELS, type VisitWithRelations } from '../types';
import { visitResultSchema, type VisitResultFormValues } from '../validation';

/**
 * Registro del resultado de una visita (Etapa 5).
 *
 * Marca la visita como realizada y guarda: resultado (interesado, sin
 * interés, quiere propuesta, indeciso, sin respuesta), nivel de
 * interés, valor de propuesta si lo hubo, comentario, próxima acción y
 * su fecha. Si el resultado es "sin interés" (descarte), el comentario
 * con el motivo es obligatorio.
 */
export function VisitResultForm({
  visit,
  onSubmit,
}: {
  visit: VisitWithRelations;
  onSubmit: (values: VisitResultFormValues) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const form = useForm<VisitResultFormValues>({
    resolver: zodResolver(visitResultSchema),
    defaultValues: {
      outcome: visit.outcome ?? 'interested',
      interest_level: visit.interest_level ?? null,
      proposal_value: visit.proposal_value ?? null,
      feedback: visit.feedback ?? '',
      next_action: visit.next_action ?? '',
      next_action_at: visit.next_action_at ? visit.next_action_at.slice(0, 16) : '',
    },
  });

  const outcome = form.watch('outcome');

  async function handleSubmit(values: VisitResultFormValues) {
    setError(null);
    setSaved(false);
    try {
      await onSubmit(values);
      setSaved(true);
    } catch (submitError) {
      setError(errorMessage(submitError));
    }
  }

  return (
    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" noValidate>
      {error && <Alert variant="error">{error}</Alert>}
      {saved && <Alert variant="success">Resultado registrado: la visita queda como realizada.</Alert>}
      {visit.status === 'done' && (
        <Alert variant="info">
          Esta visita ya tiene un resultado registrado. Puedes corregirlo aquí; se guarda el último
          valor.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label="Resultado *" error={form.formState.errors.outcome?.message}>
          <Select {...form.register('outcome')}>
            {(Object.keys(VISIT_OUTCOME_LABELS) as Array<keyof typeof VISIT_OUTCOME_LABELS>).map(
              (key) => (
                <option key={key} value={key}>
                  {VISIT_OUTCOME_LABELS[key]}
                </option>
              ),
            )}
          </Select>
        </Field>
        <Field label="Nivel de interés" error={form.formState.errors.interest_level?.message}>
          <Select
            {...form.register('interest_level', {
              setValueAs: (value) => (value === '' ? null : value),
            })}
          >
            <option value="">Sin definir</option>
            {(Object.keys(VISIT_INTEREST_LABELS) as Array<keyof typeof VISIT_INTEREST_LABELS>).map(
              (key) => (
                <option key={key} value={key}>
                  {VISIT_INTEREST_LABELS[key]}
                </option>
              ),
            )}
          </Select>
        </Field>
      </div>

      {outcome === 'proposal' && (
        <Field
          label="Valor de la propuesta (R$)"
          error={form.formState.errors.proposal_value?.message}
          hint={`Valor en reales. Ejemplo: ${formatBRL(340000)}`}
        >
          <Input
            type="number"
            min={0}
            step="0.01"
            placeholder="0,00"
            {...form.register('proposal_value', {
              setValueAs: (value) => {
                if (value === '' || value === null || value === undefined) return null;
                const n = Number(value);
                return Number.isNaN(n) ? null : n;
              },
            })}
          />
        </Field>
      )}

      <Field
        label={outcome === 'not_interested' ? 'Motivo del descarte *' : 'Comentario / opinión del cliente'}
        error={form.formState.errors.feedback?.message}
        hint={
          outcome === 'not_interested'
            ? 'El motivo es obligatorio cuando el cliente queda descartado.'
            : undefined
        }
      >
        <Textarea
          placeholder={
            outcome === 'not_interested'
              ? 'P. ej. el valor está por encima de su presupuesto.'
              : 'Qué le pareció el inmueble, qué pidió, qué le faltó…'
          }
          {...form.register('feedback')}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Próxima acción" error={form.formState.errors.next_action?.message}>
          <Input placeholder="Enviar propuesta por escrito" {...form.register('next_action')} />
        </Field>
        <Field label="Fecha de la próxima acción">
          <Input type="datetime-local" {...form.register('next_action_at')} />
        </Field>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={form.formState.isSubmitting}>
          Registrar resultado
        </Button>
      </div>
    </form>
  );
}
