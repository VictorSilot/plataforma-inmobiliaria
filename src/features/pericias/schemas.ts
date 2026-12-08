import { z } from 'zod';

/**
 * Validación de formularios del módulo de pericias judiciales (Etapa 11).
 *
 * La validación cubre la estructura (números de proceso, fechas,
 * valores). El CONTENIDO del laudo (introducción, metodología,
 * conclusión, aclaraciones) lo redacta el perito: la plataforma no lo
 * valida como correcto ni lo completa; si una sección está vacía, el
 * PDF generado lo indica como pendiente de redacción.
 *
 * NOTA: los campos anulables se declaran `.nullable()` sin
 * `.optional()` ni transformaciones, para que el tipo de entrada del
 * esquema sea igual al de salida (lo exige react-hook-form). La
 * conversión de cadena vacía a null se hace en cada `register` con
 * `setValueAs`.
 */

/** Cadena anulable (el formulario la registra como null cuando está vacía). */
const nullableString = z.string().trim().nullable();

const feesValue = z
  .number({ error: 'Introduce un valor numérico para los honorarios.' })
  .nonnegative('Los honorarios no pueden ser negativos.')
  .optional()
  .nullable();

const feesStatus = z
  .enum(['pending', 'paid', 'partially_paid', 'overdue', 'cancelled'])
  .optional()
  .nullable();

export const judicialCaseFormSchema = z.object({
  case_number: z.string().trim().min(2, 'Introduce el número del proceso.'),
  court: nullableString,
  vara: nullableString,
  comarca: nullableString,
  plaintiff_id: nullableString,
  defendant_id: nullableString,
  plaintiff_lawyer_id: nullableString,
  defendant_lawyer_id: nullableString,
  expert_id: nullableString,
  appointment_date: nullableString,
  object: z.string().trim().min(2, 'Describe el objeto de la pericia.'),
  fees_value: feesValue,
  fees_status: feesStatus,
});

export type JudicialCaseForm = z.infer<typeof judicialCaseFormSchema>;

/** Solo honorarios: el valor es el que el usuario introduce, sin cálculo. */
export const caseFeesFormSchema = z.object({
  fees_value: feesValue,
  fees_status: feesStatus,
});

export type CaseFeesForm = z.infer<typeof caseFeesFormSchema>;

export const caseQuestionFormSchema = z.object({
  asked_by: z.enum(['plaintiff', 'defendant', 'expert', 'assistant', 'other']),
  question_text: z.string().trim().min(2, 'Escribe el quesito.'),
});

export type CaseQuestionForm = z.infer<typeof caseQuestionFormSchema>;

export const answerQuestionFormSchema = z.object({
  answer_text: z.string().trim().min(1, 'Escribe la respuesta al quesito.'),
});

export type AnswerQuestionForm = z.infer<typeof answerQuestionFormSchema>;

export const caseProceedingFormSchema = z
  .object({
    type: z.enum(['hearing', 'filing', 'decision', 'deadline', 'expert_report', 'other']),
    description: z.string().trim().min(2, 'Describe el andamiento.'),
    occurred_at: z.string().trim().min(1, 'Indica la fecha y hora del andamiento.'),
    deadline_at: nullableString,
  })
  .refine(
    (values) => values.type !== 'deadline' || Boolean(values.deadline_at?.trim()),
    { message: 'Un plazo necesita su fecha de vencimiento.', path: ['deadline_at'] },
  );

export type CaseProceedingForm = z.infer<typeof caseProceedingFormSchema>;

export const caseDiligenceFormSchema = z.object({
  type: z.enum(['inspection', 'measurement', 'photo', 'interview', 'document_collection', 'other']),
  description: nullableString,
  scheduled_at: nullableString,
  property_id: nullableString,
});

export type CaseDiligenceForm = z.infer<typeof caseDiligenceFormSchema>;

/** Secciones del laudo: todas opcionales en contenido; las vacías quedan pendientes. */
export const laudoDraftFormSchema = z.object({
  introduccion: z.string(),
  metodologia: z.string(),
  conclusion: z.string(),
  aclaraciones: z.string(),
});

export type LaudoDraftForm = z.infer<typeof laudoDraftFormSchema>;
