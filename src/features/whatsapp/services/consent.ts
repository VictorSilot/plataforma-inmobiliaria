/**
 * Consentimiento para WhatsApp (Etapa 14).
 *
 * REGISTRO DE CONSENTIMIENTO: el modelo de datos NO define una tabla
 * `whatsapp_optins` separada. El consentimiento vive en el contacto
 * (modelo §1.3 y §4.1: contacts.consent_lgpd_at y
 * contacts.consent_lgpd_source), y su alta o revocación deja además
 * una nota en contact_interactions (patrón de la Etapa 3).
 *
 * REGLA: ningún mensaje se encola para un contacto sin
 * consent_lgpd_at registrado. `assertWhatsAppConsent` es la puerta
 * que todos los servicios de envío deben cruzar antes de escribir
 * una fila en `messages`.
 *
 * Alcance: el consentimiento LGPD del contacto cubre los mensajes
 * transaccionales y de seguimiento de sus operaciones activas
 * (confirmación de visita que pidió, recordatorio de vencimiento de
 * su alquiler). Los mensajes de marketing u ofertas requieren un
 * opt-in explícito de marketing, que Victor debe confirmar con su
 * asesor (texto pendiente, ver STAGE_LOG Etapa 3); esta etapa NO
 * envía marketing.
 */

export interface ContactConsent {
  id: string;
  full_name: string;
  whatsapp: string | null;
  consent_lgpd_at: string | null;
  consent_lgpd_source: string | null;
}

/** true solo si el contacto tiene consentimiento registrado. */
export function hasWhatsAppConsent(contact: ContactConsent | null | undefined): boolean {
  return Boolean(contact?.consent_lgpd_at);
}

/**
 * Puerta de consentimiento: lanza un error claro si el contacto no
 * tiene consentimiento registrado o no tiene número de WhatsApp.
 * Ningún mensaje se encola sin pasar por aquí.
 */
export function assertWhatsAppConsent(contact: ContactConsent | null | undefined): void {
  if (!contact) throw new Error('Contacto no encontrado: no se puede enviar ningún mensaje.');
  if (!hasWhatsAppConsent(contact)) {
    throw new Error(
      `El contacto ${contact.full_name} no tiene consentimiento de WhatsApp registrado. ` +
        'Registra el consentimiento en su ficha (CRM) antes de enviarle mensajes.',
    );
  }
  if (!contact.whatsapp) {
    throw new Error(`El contacto ${contact.full_name} no tiene número de WhatsApp registrado.`);
  }
}
