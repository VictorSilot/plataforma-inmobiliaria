import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { AGENCY_PHONE_DIGITS, type AgencyService } from '../content';
import { SendIcon } from './icons';

/**
 * Diálogo de solicitud de servicio (Etapa 17).
 *
 * Copia el diálogo del sitio de referencia (su ServiceRequestDialog):
 * Nombre completo, Email, WhatsApp y Mensaje opcional, con la misma
 * validación (nombre ≥ 2 caracteres, email válido, WhatsApp de 10 a
 * 15 dígitos y caracteres de teléfono, mensaje ≤ 500 caracteres).
 * Al enviar, abre WhatsApp con el mismo mensaje formateado del sitio
 * de referencia.
 *
 * Diferencia con la referencia (adaptación, no cambio de diseño):
 * el sitio de referencia también crea un lead en su tabla `leads` de
 * Supabase; esta plataforma no tiene ese formulario público y la
 * Etapa 17 no toca el esquema, así que aquí la solicitud llega solo
 * por WhatsApp. El cliente puede registrar el contacto después en el
 * CRM, como con cualquier otro contacto de WhatsApp.
 */

const requestSchema = z.object({
  name: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres').max(100),
  email: z.string().email('Por favor, insira um email válido'),
  phone: z
    .string()
    .min(10, 'O WhatsApp deve ter pelo menos 10 dígitos')
    .max(15, 'O WhatsApp deve ter no máximo 15 dígitos')
    .regex(/^[\d\s()+-]+$/, 'Por favor, insira um número válido'),
  message: z.string().max(500, 'A mensagem deve ter no máximo 500 caracteres').optional(),
});

type RequestForm = z.infer<typeof requestSchema>;

function serviceRequestWhatsappLink(
  service: AgencyService,
  data: RequestForm,
): string {
  const lines = [
    '🏠 *Solicitação de Serviço*',
    '',
    `*Serviço:* ${service.title}`,
    `*Cliente:* ${data.name}`,
    `*Email:* ${data.email}`,
    `*WhatsApp:* ${data.phone}`,
  ];
  if (data.message?.trim()) lines.push(`*Mensagem:* ${data.message.trim()}`);
  return `https://wa.me/55${AGENCY_PHONE_DIGITS}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function ServiceRequestDialog({
  service,
  open,
  onClose,
}: {
  service: AgencyService | null;
  open: boolean;
  onClose: () => void;
}) {
  const form = useForm<RequestForm>({
    resolver: zodResolver(requestSchema),
    defaultValues: { name: '', email: '', phone: '', message: '' },
  });

  if (!service) return null;

  const submit = (data: RequestForm) => {
    window.open(serviceRequestWhatsappLink(service, data), '_blank', 'noopener,noreferrer');
    form.reset();
    onClose();
  };

  return (
    <Modal open={open} title={`Solicitar ${service.title}`} onClose={onClose}>
      <p className="mb-4 text-sm text-slate-600">
        Preencha seus dados para solicitar o serviço. Você será direcionado
        para o WhatsApp para confirmar a solicitação.
      </p>
      <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
        <Field label="Nome completo *" error={form.formState.errors.name?.message}>
          <Input
            {...form.register('name')}
            placeholder="Seu nome completo"
            autoComplete="name"
          />
        </Field>

        <Field label="Email *" error={form.formState.errors.email?.message}>
          <Input
            {...form.register('email')}
            type="email"
            placeholder="seu@email.com"
            autoComplete="email"
          />
        </Field>

        <Field label="WhatsApp *" error={form.formState.errors.phone?.message}>
          <Input
            {...form.register('phone')}
            type="tel"
            placeholder="(67) 99999-9999"
            autoComplete="tel"
          />
        </Field>

        <Field
          label="Mensagem"
          error={form.formState.errors.message?.message}
          hint="Opcional — até 500 caracteres."
        >
          <Textarea
            {...form.register('message')}
            placeholder="Descreva sua necessidade (opcional)"
            rows={3}
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" className="gradient-gold text-[#141f38] hover:opacity-90">
            <SendIcon className="h-4 w-4" />
            Enviar via WhatsApp
          </Button>
        </div>
      </form>
    </Modal>
  );
}
