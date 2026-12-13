import { z } from 'zod';

/**
 * Validação de formulários do módulo de perícias judiciais (Etapa 11).
 *
 * A validação cobre a estrutura (números de processo, datas,
 * valores). O CONTEÚDO do laudo (introdução, metodologia,
 * conclusão, esclarecimentos) o redige o perito: a plataforma não o
 * valida como correto nem o conclui; se uma seção está vazia, o
 * PDF gerado o indica como pendente de redação.
 *
 * NOTA: os campos anuláveis se declaram `.nullable()` sem
 * `.optional()` nem transformações, para que o tipo de entrada do
 * esquema seja igual ao de saída (o exige react-hook-form). A
 * conversão de string vazia a null se faz em cada `register` com
 * `setValueAs`.
 */

/** String anulável (o formulário a registra como null quando está vazia). */
const nullableString = z.string().trim().nullable();

const feesValue = z
  .number({ error: 'Digite um valor numérico para os honorários.' })
  .nonnegative('Os honorários não podem ser negativos.')
  .optional()
  .nullable();

const feesStatus = z
  .enum(['pending', 'paid', 'partially_paid', 'overdue', 'cancelled'])
  .optional()
  .nullable();

export const judicialCaseFormSchema = z.object({
  case_number: z.string().trim().min(2, 'Relatório o número do processo.'),
  court: nullableString,
  vara: nullableString,
  comarca: nullableString,
  plaintiff_id: nullableString,
  defendant_id: nullableString,
  plaintiff_lawyer_id: nullableString,
  defendant_lawyer_id: nullableString,
  expert_id: nullableString,
  appointment_date: nullableString,
  object: z.string().trim().min(2, 'Descreva o objeto da perícia.'),
  fees_value: feesValue,
  fees_status: feesStatus,
});

export type JudicialCaseForm = z.infer<typeof judicialCaseFormSchema>;

/** Apenas honorários: o valor é o que o usuário informa, sem cálculo. */
export const caseFeesFormSchema = z.object({
  fees_value: feesValue,
  fees_status: feesStatus,
});

export type CaseFeesForm = z.infer<typeof caseFeesFormSchema>;

export const caseQuestionFormSchema = z.object({
  asked_by: z.enum(['plaintiff', 'defendant', 'expert', 'assistant', 'other']),
  question_text: z.string().trim().min(2, 'Escreva o quesito.'),
});

export type CaseQuestionForm = z.infer<typeof caseQuestionFormSchema>;

export const answerQuestionFormSchema = z.object({
  answer_text: z.string().trim().min(1, 'Escreva a resposta ao quesito.'),
});

export type AnswerQuestionForm = z.infer<typeof answerQuestionFormSchema>;

export const caseProceedingFormSchema = z
  .object({
    type: z.enum(['hearing', 'filing', 'decision', 'deadline', 'expert_report', 'other']),
    description: z.string().trim().min(2, 'Descreva o andamento.'),
    occurred_at: z.string().trim().min(1, 'Relatório a data e hora do andamento.'),
    deadline_at: nullableString,
  })
  .refine(
    (values) => values.type !== 'deadline' || Boolean(values.deadline_at?.trim()),
    { message: 'Um prazo precisa da sua data de vencimento.', path: ['deadline_at'] },
  );

export type CaseProceedingForm = z.infer<typeof caseProceedingFormSchema>;

export const caseDiligenceFormSchema = z.object({
  type: z.enum(['inspection', 'measurement', 'photo', 'interview', 'document_collection', 'other']),
  description: nullableString,
  scheduled_at: nullableString,
  property_id: nullableString,
});

export type CaseDiligenceForm = z.infer<typeof caseDiligenceFormSchema>;

/** Seções do laudo: todas opcionais em conteúdo; as vazias ficam pendentes. */
export const laudoDraftFormSchema = z.object({
  introduccion: z.string(),
  metodologia: z.string(),
  conclusion: z.string(),
  aclaraciones: z.string(),
});

export type LaudoDraftForm = z.infer<typeof laudoDraftFormSchema>;
