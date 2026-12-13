/**
 * Consentimento para WhatsApp (Etapa 14).
 *
 * REGISTRO DE CONSENTIMENTO: o modelo de dados NÃO define uma tabela
 * `whatsapp_optins` separada. O consentimento vive no contato
 * (modelo §1.3 e §4.1: contacts.consent_lgpd_at e
 * contacts.consent_lgpd_source), e seu registro ou revogação deixa ainda
 * uma nota em contact_interactions (padrão da Etapa 3).
 *
 * REGRA: nenhuma mensagem é enfileirada para um contato sem
 * consent_lgpd_at registrado. `assertWhatsAppConsent` é a porta
 * que todos os serviços de envio devem atravessar antes de escrever
 * uma linha em `messages`.
 *
 * Alcance: o consentimento LGPD do contato cobre as mensagens
 * transacionais e de acompanhamento de suas operações ativas
 * (confirmação de visita que ele pediu, lembrete de vencimento do
 * seu aluguel). Mensagens de marketing ou ofertas exigem um
 * opt-in explícito de marketing, que Victor deve confirmar com seu
 * assessor (texto pendente, ver STAGE_LOG Etapa 3); esta etapa NÃO
 * envia marketing.
 */

export interface ContactConsent {
  id: string;
  full_name: string;
  whatsapp: string | null;
  consent_lgpd_at: string | null;
  consent_lgpd_source: string | null;
}

/** true somente se o contato tiver consentimento registrado. */
export function hasWhatsAppConsent(contact: ContactConsent | null | undefined): boolean {
  return Boolean(contact?.consent_lgpd_at);
}

/**
 * Porta de consentimento: lança um erro claro se o contato não
 * tiver consentimento registrado ou não tiver número de WhatsApp.
 * Nenhuma mensagem é enfileirada sem passar por aqui.
 */
export function assertWhatsAppConsent(contact: ContactConsent | null | undefined): void {
  if (!contact) throw new Error('Contato não encontrado: nenhuma mensagem pode ser enviada.');
  if (!hasWhatsAppConsent(contact)) {
    throw new Error(
      `O contato ${contact.full_name} não tem consentimento de WhatsApp registrado. ` +
        'Registre o consentimento na ficha dele (CRM) antes de enviar mensagens.',
    );
  }
  if (!contact.whatsapp) {
    throw new Error(`O contato ${contact.full_name} não tem número de WhatsApp registrado.`);
  }
}
