import { z } from 'zod';

/**
 * Esquemas dos formulários públicos do portal (Etapa 13).
 *
 * O visitante não tem sessão: pede-se o mínimo para contatá-lo
 * (nome + e-mail ou telefone) e nada mais. A mensagem é opcional.
 * A solicitação de visita exige data e hora futuras.
 */

export const portalInquirySchema = z
  .object({
    visitorName: z.string().trim().min(2, 'Informe seu nome.').max(120, 'O nome é muito longo.'),
    visitorEmail: z
      .string()
      .trim()
      .max(120, 'O e-mail é muito longo.')
      .email('Informe um e-mail válido.')
      .optional()
      .or(z.literal('')),
    visitorPhone: z
      .string()
      .trim()
      .max(20, 'O telefone é muito longo.')
      .optional()
      .or(z.literal('')),
    message: z
      .string()
      .trim()
      .max(1000, 'A mensagem não pode passar de 1000 caracteres.')
      .optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.visitorEmail && !values.visitorPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visitorEmail'],
        message: 'Informe um e-mail ou um telefone para podermos entrar em contato.',
      });
    }
  });

export type PortalInquiryFormValues = z.infer<typeof portalInquirySchema>;

export const portalVisitSchema = z
  .object({
    visitorName: z.string().trim().min(2, 'Informe seu nome.').max(120, 'O nome é muito longo.'),
    visitorEmail: z
      .string()
      .trim()
      .max(120, 'O e-mail é muito longo.')
      .email('Informe um e-mail válido.')
      .optional()
      .or(z.literal('')),
    visitorPhone: z
      .string()
      .trim()
      .max(20, 'O telefone é muito longo.')
      .optional()
      .or(z.literal('')),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data é obrigatória.'),
    time: z.string().regex(/^\d{2}:\d{2}$/, 'O horário é obrigatório.'),
    message: z
      .string()
      .trim()
      .max(1000, 'A mensagem não pode passar de 1000 caracteres.')
      .optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.visitorEmail && !values.visitorPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visitorEmail'],
        message: 'Informe um e-mail ou um telefone para podermos entrar em contato.',
      });
    }
    const scheduledAt = new Date(`${values.date}T${values.time}:00`);
    if (!Number.isNaN(scheduledAt.getTime()) && scheduledAt.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['date'],
        message: 'A visita deve ser em uma data e horário futuros.',
      });
    }
  });

export type PortalVisitFormValues = z.infer<typeof portalVisitSchema>;

/** Combina data (yyyy-MM-dd) e hora (HH:mm) locais em um ISO UTC. */
export function combineDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}
