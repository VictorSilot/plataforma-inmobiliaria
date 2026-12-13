import { z } from 'zod';

/**
 * Validação de visitas (Etapa 5).
 *
 * O formulário coleta data e hora separadamente (inputs date e time)
 * e duração prevista; o serviço os combina em scheduled_at. O
 * resultado é registrado em um formulário separado: se o resultado for
 * "sem interesse" (descarte), o motivo é obrigatório.
 *
 * Nota de tipos: o esquema não usa .default() nem z.coerce para que o
 * tipo de entrada e o de saída coincidam (React Hook Form valida com
 * o tipo de entrada). A duração padrão (60 minutos) vive no
 * formulário e os campos numéricos são convertidos com valueAsNumber /
 * setValueAs ao registrá-los.
 */

export const visitScheduleSchema = z.object({
  property_id: z.string().uuid('Selecione o imóvel.'),
  client_id: z.string().uuid('Selecione o cliente.'),
  broker_id: z.string().uuid('Selecione o corretor.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data é obrigatória.'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'A hora é obrigatória.'),
  duration_minutes: z
    .number()
    .int('A duração deve ser um número inteiro de minutos.')
    .min(1, 'A duração deve ser maior que 0.')
    .max(480, 'A duração não pode passar de 480 minutos (8 horas).'),
  status: z.enum(['scheduled', 'confirmed', 'done', 'cancelled', 'no_show', 'rescheduled']),
});

export type VisitScheduleFormValues = z.infer<typeof visitScheduleSchema>;

/** Combina data (yyyy-MM-dd) e hora (HH:mm) locais em um ISO UTC. */
export function combineDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}

/** Parte da data (yyyy-MM-dd) de um ISO, em hora local. */
export function isoToDatePart(iso: string): string {
  const date = new Date(iso);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parte da hora (HH:mm) de um ISO, em hora local. */
export function isoToTimePart(iso: string): string {
  const date = new Date(iso);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const visitResultSchema = z
  .object({
    outcome: z.enum(['interested', 'not_interested', 'proposal', 'undecided', 'no_answer']),
    interest_level: z.enum(['low', 'medium', 'high']).optional().nullable(),
    proposal_value: z
      .number()
      .nonnegative('A proposta não pode ser negativa.')
      .optional()
      .nullable(),
    feedback: z.string().max(2000, 'O comentário não pode passar de 2000 caracteres.').optional().nullable(),
    next_action: z.string().max(500, 'A próxima ação não pode passar de 500 caracteres.').optional().nullable(),
    next_action_at: z.string().optional().nullable(),
  })
  .refine(
    (values) => values.outcome !== 'not_interested' || (values.feedback ?? '').trim().length > 0,
    {
      message: 'Informe o motivo do descarte no comentário.',
      path: ['feedback'],
    },
  );

export type VisitResultFormValues = z.infer<typeof visitResultSchema>;
