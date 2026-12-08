import { describe, expect, it } from 'vitest';
import {
  assertWhatsAppConsent,
  hasWhatsAppConsent,
  type ContactConsent,
} from '../../../src/features/whatsapp/services/consent';

/**
 * Pruebas del registro de consentimiento (Etapa 14): sin consentimiento
 * registrado, ningún mensaje se encola.
 */

const WITH_CONSENT: ContactConsent = {
  id: 'c1',
  full_name: 'João Inquilino de Prueba',
  whatsapp: '+55 67 99999-6666',
  consent_lgpd_at: '2026-12-01T10:00:00Z',
  consent_lgpd_source: 'formulario de captación (prueba)',
};

const WITHOUT_CONSENT: ContactConsent = {
  id: 'c2',
  full_name: 'Comprador Sin Consentimiento',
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
  it('true con consentimiento registrado', () => {
    expect(hasWhatsAppConsent(WITH_CONSENT)).toBe(true);
  });

  it('false sin consentimiento', () => {
    expect(hasWhatsAppConsent(WITHOUT_CONSENT)).toBe(false);
  });

  it('false sin contacto', () => {
    expect(hasWhatsAppConsent(null)).toBe(false);
    expect(hasWhatsAppConsent(undefined)).toBe(false);
  });
});

describe('assertWhatsAppConsent', () => {
  it('no lanza con consentimiento y número', () => {
    expect(() => assertWhatsAppConsent(WITH_CONSENT)).not.toThrow();
  });

  it('lanza sin consentimiento registrado', () => {
    expect(() => assertWhatsAppConsent(WITHOUT_CONSENT)).toThrow('no tiene consentimiento de WhatsApp');
  });

  it('lanza sin número de WhatsApp aunque haya consentimiento', () => {
    expect(() => assertWhatsAppConsent(WITHOUT_PHONE)).toThrow('no tiene número de WhatsApp');
  });

  it('lanza sin contacto', () => {
    expect(() => assertWhatsAppConsent(null)).toThrow('Contacto no encontrado');
  });
});
