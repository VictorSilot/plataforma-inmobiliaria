import { describe, expect, it } from 'vitest';
import {
  assertWhatsAppConsent,
  hasWhatsAppConsent,
  type ContactConsent,
} from '../../../src/features/whatsapp/services/consent';

/**
 * Testes do registro de consentimento (Etapa 14): sem consentimento
 * registrado, nenhuma mensagem é enfileirada.
 */

const WITH_CONSENT: ContactConsent = {
  id: 'c1',
  full_name: 'João Inquilino de Teste',
  whatsapp: '+55 67 99999-6666',
  consent_lgpd_at: '2026-12-01T10:00:00Z',
  consent_lgpd_source: 'formulário de captação (teste)',
};

const WITHOUT_CONSENT: ContactConsent = {
  id: 'c2',
  full_name: 'Comprador Sem Consentimento',
  whatsapp: '+55 67 99999-4445',
  consent_lgpd_at: null,
  consent_lgpd_source: null,
};

const WITHOUT_PHONE: ContactConsent = {
  ...WITH_CONSENT,
  id: 'c3',
  whatsapp: null,
};

describe('hasWhatsAppConsent', () => {
  it('true com consentimento registrado', () => {
    expect(hasWhatsAppConsent(WITH_CONSENT)).toBe(true);
  });

  it('false sem consentimento', () => {
    expect(hasWhatsAppConsent(WITHOUT_CONSENT)).toBe(false);
  });

  it('false sem contato', () => {
    expect(hasWhatsAppConsent(null)).toBe(false);
    expect(hasWhatsAppConsent(undefined)).toBe(false);
  });
});

describe('assertWhatsAppConsent', () => {
  it('não lança com consentimento e número', () => {
    expect(() => assertWhatsAppConsent(WITH_CONSENT)).not.toThrow();
  });

  it('lança sem consentimento registrado', () => {
    expect(() => assertWhatsAppConsent(WITHOUT_CONSENT)).toThrow('não tem consentimento de WhatsApp');
  });

  it('lança sem número de WhatsApp mesmo havendo consentimento', () => {
    expect(() => assertWhatsAppConsent(WITHOUT_PHONE)).toThrow('não tem número de WhatsApp');
  });

  it('lança sem contato', () => {
    expect(() => assertWhatsAppConsent(null)).toThrow('Contato não encontrado');
  });
});
