import { z } from 'zod';

/**
 * Esquemas de los formularios públicos del portal (Etapa 13).
 *
 * El visitante no tiene sesión: se pide lo mínimo para contactarlo
 * (nombre + correo o teléfono) y nada más. El mensaje es opcional.
 * La solicitud de visita exige fecha y hora futuras.
 */

export const portalInquirySchema = z
  .object({
    visitorName: z
      .string()
      .trim()
      .min(2, 'Escribe tu nombre.')
      .max(120, 'El nombre es demasiado largo.'),
    visitorEmail: z
      .string()
      .trim()
      .max(120, 'El correo es demasiado largo.')
      .email('Escribe un correo válido.')
      .optional()
      .or(z.literal('')),
    visitorPhone: z
      .string()
      .trim()
      .max(20, 'El teléfono es demasiado largo.')
      .optional()
      .or(z.literal('')),
    message: z.string().trim().max(1000, 'El mensaje no puede superar 1000 caracteres.').optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.visitorEmail && !values.visitorPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visitorEmail'],
        message: 'Deja un correo o un teléfono para que podamos contactarte.',
      });
    }
  });

export type PortalInquiryFormValues = z.infer<typeof portalInquirySchema>;

export const portalVisitSchema = z
  .object({
    visitorName: z
      .string()
      .trim()
      .min(2, 'Escribe tu nombre.')
      .max(120, 'El nombre es demasiado largo.'),
    visitorEmail: z
      .string()
      .trim()
      .max(120, 'El correo es demasiado largo.')
      .email('Escribe un correo válido.')
      .optional()
      .or(z.literal('')),
    visitorPhone: z
      .string()
      .trim()
      .max(20, 'El teléfono es demasiado largo.')
      .optional()
      .or(z.literal('')),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha es obligatoria.'),
    time: z.string().regex(/^\d{2}:\d{2}$/, 'La hora es obligatoria.'),
    message: z.string().trim().max(1000, 'El mensaje no puede superar 1000 caracteres.').optional(),
  })
  .superRefine((values, ctx) => {
    if (!values.visitorEmail && !values.visitorPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visitorEmail'],
        message: 'Deja un correo o un teléfono para que podamos contactarte.',
      });
    }
    const scheduledAt = new Date(`${values.date}T${values.time}:00`);
    if (!Number.isNaN(scheduledAt.getTime()) && scheduledAt.getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['date'],
        message: 'La visita debe ser en una fecha y hora futuras.',
      });
    }
  });

export type PortalVisitFormValues = z.infer<typeof portalVisitSchema>;

/** Combina fecha (yyyy-MM-dd) y hora (HH:mm) locales en un ISO UTC. */
export function combineDateTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString();
}
