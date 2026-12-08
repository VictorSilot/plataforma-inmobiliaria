import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Badge, Button, Field, Input, Modal } from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';
import { useGrantConsent, useRevokeConsent } from '../hooks';
import type { Contact } from '../types';

const consentSchema = z.object({
  source: z.string().trim().min(2, 'Indica el origen del consentimiento (p. ej. formulario presencial, WhatsApp).'),
});

type ConsentFormValues = z.infer<typeof consentSchema>;

/**
 * Consentimiento LGPD de un contacto.
 *
 * Registrar: guarda fecha y origen en el contacto y una nota en el
 * historial con el usuario que lo registró. Revocar: limpia fecha y
 * origen y deja constancia en el historial con fecha y usuario. El texto
 * de consentimiento lo aporta Victor o su asesor; aquí no se inventa
 * ningún texto legal.
 */
export function ConsentSection({ companyId, contact }: { companyId: string; contact: Contact }) {
  const grantMutation = useGrantConsent(companyId, contact.id);
  const revokeMutation = useRevokeConsent(companyId, contact.id);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ConsentFormValues>({ resolver: zodResolver(consentSchema) });

  const hasConsent = Boolean(contact.consent_lgpd_at);
  const error = grantMutation.error ?? revokeMutation.error;

  const onGrant = async (values: ConsentFormValues) => {
    try {
      await grantMutation.mutateAsync(values.source);
      reset();
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  const onRevoke = async () => {
    try {
      await revokeMutation.mutateAsync();
      setConfirmRevoke(false);
    } catch {
      // El error queda visible en el Alert inferior.
    }
  };

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{errorMessage(error)}</Alert>}
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-700">Estado:</span>
        {hasConsent ? (
          <>
            <Badge variant="success">Consentimiento registrado</Badge>
            <span className="text-slate-600">
              el {formatDateTime(contact.consent_lgpd_at)}
              {contact.consent_lgpd_source ? ` · origen: ${contact.consent_lgpd_source}` : ''}
            </span>
          </>
        ) : (
          <Badge variant="warning">Sin consentimiento registrado</Badge>
        )}
      </p>

      {!hasConsent && (
        <form onSubmit={handleSubmit(onGrant)} className="space-y-3" noValidate>
          <Field label="Origen del consentimiento *" error={errors.source?.message}>
            <Input
              {...register('source')}
              placeholder="p. ej. formulario presencial, WhatsApp, correo"
            />
          </Field>
          <Button type="submit" loading={isSubmitting} size="sm">
            Registrar consentimiento
          </Button>
        </form>
      )}

      {hasConsent && (
        <Button variant="secondary" size="sm" onClick={() => setConfirmRevoke(true)}>
          Revocar consentimiento
        </Button>
      )}

      <Modal open={confirmRevoke} title="Revocar consentimiento LGPD" onClose={() => setConfirmRevoke(false)}>
        <p className="text-sm text-slate-700">
          Se revocará el consentimiento para contacto/comunicación de {contact.full_name}. La
          revocación quedará registrada en el historial con fecha y usuario. No podrás enviarle
          mensajes de marketing u ofertas hasta que vuelva a dar su consentimiento.
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" size="sm" loading={revokeMutation.isPending} onClick={onRevoke}>
            Revocar consentimiento
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirmRevoke(false)}>
            Cancelar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
