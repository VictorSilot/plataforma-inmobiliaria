import { z } from 'zod';

/**
 * Validación de visitas (Etapa 5).
 *
 * El formulario recoge fecha y hora por separado (inputs date y time)
 * y duración prevista; el servicio los combina en scheduled_at. El
 * resultado se registra en un formulario aparte: si el resultado es
 * "sin interés" (descarte), el motivo es obligatorio.
 *
 * Nota de tipos: el esquema no usa .default() ni z.coerce para que el
 * tipo de entrada y el de salida coincidan (React Hook Form valida con
 * el tipo de entrada). La duración por defecto (60 minutos) vive en el
 * formulario y los campos numéricos se convierten con valueAsNumber /
 * setValueAs al registrarlos.
 */

export const visitScheduleSchema = z.object({
  property_id: z.string().uuid('Selecciona el inmueble.'),
  client_id: z.string().uuid('Selecciona el cliente.'),
  broker_id: z.string().uuid('Selecciona el corredor.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha es obligatoria.'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'La hora es obligatoria.'),
  duration_minutes: z
    .number()
    .int('La duración debe ser un número entero de minutos.')
    .min(1, 'La duración debe ser mayor que 0.')
    .max(480, 'La duración no puede superar 480 minutos (8 horas).'),
  status: z.enum(['scheduled', 'confirmed', 'done', 'cancelled', 'no_show', 'rescheduled']),
});

export type VisitScheduleFormValues = z.infer<typeof visitScheduleSchema>;

/** Combina fecha (yyyy-MM-dd) y hora (HH:mm) locales en un ISO UTC. */
export function combineDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}

/** Parte de fecha (yyyy-MM-dd) de un ISO, en hora local. */
export function isoToDatePart(iso: string): string {
  const date = new Date(iso);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parte de hora (HH:mm) de un ISO, en hora local. */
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
      .nonnegative('La propuesta no puede ser negativa.')
      .optional()
      .nullable(),
    feedback: z.string().max(2000, 'El comentario no puede superar 2000 caracteres.').optional().nullable(),
    next_action: z.string().max(500, 'La próxima acción no puede superar 500 caracteres.').optional().nullable(),
    next_action_at: z.string().optional().nullable(),
  })
  .refine(
    (values) => values.outcome !== 'not_interested' || (values.feedback ?? '').trim().length > 0,
    {
      message: 'Indica el motivo del descarte en el comentario.',
      path: ['feedback'],
    },
  );

export type VisitResultFormValues = z.infer<typeof visitResultSchema>;
