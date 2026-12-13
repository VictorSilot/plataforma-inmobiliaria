import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Badge, Button, Field, Input, Modal } from '@/components/ui';
import { errorMessage, formatDateTime } from '@/lib/utils';
import { useGrantConsent, useRevokeConsent } from '../hooks';
import type { Contact } from '../types';

const consentSchema = z.object({
  source: z.string().trim().min(2, 'Informe a origem do consentimento (ex.: formulário presencial, WhatsApp).'),
});

type ConsentFormValues = z.infer<typeof consentSchema>;

/**
 * Consentimento LGPD de um contato.
 *
 * Registrar: salva data e origem no contato e uma nota no
 * histórico com o usuário que o registrou. Revogar: limpa data e
 * origem e deixa registro no histórico com data e usuário. O texto
 * de consentimento é fornecido por Victor ou seu assessor; aqui não se inventa
 * nenhum texto legal.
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
      // O erro fica visível no Alert abaixo.
    }
  };

  const onRevoke = async () => {
    try {
      await revokeMutation.mutateAsync();
      setConfirmRevoke(false);
    } catch {
      // O erro fica visível no Alert abaixo.
    }
  };

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{errorMessage(error)}</Alert>}
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-700">Status:</span>
        {hasConsent ? (
          <>
            <Badge variant="success">Consentimento registrado</Badge>
            <span className="text-slate-600">
              em {formatDateTime(contact.consent_lgpd_at)}
              {contact.consent_lgpd_source ? ` · origem: ${contact.consent_lgpd_source}` : ''}
            </span>
          </>
        ) : (
          <Badge variant="warning">Sem consentimento registrado</Badge>
        )}
      </p>

      {!hasConsent && (
        <form onSubmit={handleSubmit(onGrant)} className="space-y-3" noValidate>
          <Field label="Origem do consentimento *" error={errors.source?.message}>
            <Input
              {...register('source')}
              placeholder="ex.: formulário presencial, WhatsApp, e-mail"
            />
          </Field>
          <Button type="submit" loading={isSubmitting} size="sm">
            Registrar consentimento
          </Button>
        </form>
      )}

      {hasConsent && (
        <Button variant="secondary" size="sm" onClick={() => setConfirmRevoke(true)}>
          Revogar consentimento
        </Button>
      )}

      <Modal open={confirmRevoke} title="Revogar consentimento LGPD" onClose={() => setConfirmRevoke(false)}>
        <p className="text-sm text-slate-700">
          O consentimento para contato/comunicação de {contact.full_name} será revogado. A
          revogação ficará registrada no histórico com data e usuário. Você não poderá enviar
          mensagens de marketing ou ofertas até que ele dê o consentimento novamente.
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" size="sm" loading={revokeMutation.isPending} onClick={onRevoke}>
            Revogar consentimento
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirmRevoke(false)}>
            Cancelar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
