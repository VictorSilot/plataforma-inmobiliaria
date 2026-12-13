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
 * Registro do resultado de uma visita (Etapa 5).
 *
 * Marca a visita como realizada e salva: resultado (interessado, sem
 * interesse, quer proposta, indeciso, sem resposta), nível de
 * interesse, valor da proposta se houver, comentário, próxima ação e
 * sua data. Se o resultado for "sem interesse" (descarte), o comentário
 * com o motivo é obrigatório.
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
      {saved && <Alert variant="success">Resultado registrado: a visita fica como realizada.</Alert>}
      {visit.status === 'done' && (
        <Alert variant="info">
          Esta visita já tem um resultado registrado. Você pode corrigi-lo aqui; é salvo o último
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
        <Field label="Nível de interesse" error={form.formState.errors.interest_level?.message}>
          <Select
            {...form.register('interest_level', {
              setValueAs: (value) => (value === '' ? null : value),
            })}
          >
            <option value="">Não definido</option>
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
          label="Valor da proposta (R$)"
          error={form.formState.errors.proposal_value?.message}
          hint={`Valor em reais. Exemplo: ${formatBRL(340000)}`}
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
        label={outcome === 'not_interested' ? 'Motivo do descarte *' : 'Comentário / opinião do cliente'}
        error={form.formState.errors.feedback?.message}
        hint={
          outcome === 'not_interested'
            ? 'O motivo é obrigatório quando o cliente é descartado.'
            : undefined
        }
      >
        <Textarea
          placeholder={
            outcome === 'not_interested'
              ? 'Ex.: o valor está acima do orçamento dele.'
              : 'O que ele achou do imóvel, o que pediu, o que faltou…'
          }
          {...form.register('feedback')}
        />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label="Próxima ação" error={form.formState.errors.next_action?.message}>
          <Input placeholder="Enviar proposta por escrito" {...form.register('next_action')} />
        </Field>
        <Field label="Data da próxima ação">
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
