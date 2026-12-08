import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anonymizeContactAndVerify,
  exportContactData,
} from '../../../src/features/auditoria/services/lgpd';
import { createMockFrom, type CallRecord, type TableResult } from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: { from: () => ({ upload: vi.fn(), createSignedUrl: vi.fn(), remove: vi.fn() }) },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

/**
 * Herramientas LGPD (Etapa 15): exportación de datos personales y
 * anonimización con verificación (reutiliza el servicio de la Etapa 3).
 */
describe('auditoria: LGPD', () => {
  const companyId = 'a1500000-0000-0000-0000-000000000001';
  const contactId = 'c1500000-0000-0000-0000-000000000001';
  const userId = 'u1500000-0000-0000-0000-000000000001';

  const contactRow = {
    id: contactId,
    company_id: companyId,
    type: 'person',
    full_name: 'María Propietaria de Prueba',
    cpf: '123.456.789-00',
    email: 'maria.prueba@ejemplo.invalid',
    phone: '+55 67 99999-4444',
    status: 'active',
    contact_profiles: [{ role: 'owner' }],
  };

  beforeEach(() => {
    calls.length = 0;
    results.clear();
    results.set('contacts', {
      maybeSingle: { data: contactRow, error: null },
      default: { data: [contactRow], error: null },
    });
    for (const table of [
      'contact_profiles',
      'contact_documents',
      'contact_interactions',
      'contact_tasks',
      'visits',
      'contracts',
      'rental_contracts',
      'messages',
      'listing_inquiries',
    ]) {
      results.set(table, { default: { data: [], error: null } });
    }
    results.set('contact_interactions', {
      default: { data: [{ id: 'i1', type: 'note', subject: 'Llamada de prueba' }], error: null },
    });
    results.set('audit_log', { default: { data: null, error: null } });
  });

  it('exporta todos los datos personales del contacto en un único objeto', async () => {
    const { exportData, auditLogged } = await exportContactData(companyId, contactId, userId);
    expect(exportData.contactId).toBe(contactId);
    expect(exportData.companyId).toBe(companyId);
    expect((exportData.contact as { full_name: string }).full_name).toBe(
      'María Propietaria de Prueba',
    );
    expect(exportData.interactions).toHaveLength(1);
    expect(exportData.contracts).toEqual([]);
    expect(exportData.scopeNote).toContain('LGPD');
    expect(auditLogged).toBe(true);
    // La exportación consulta todas las tablas con datos del contacto.
    for (const table of [
      'contact_profiles',
      'visits',
      'contracts',
      'rental_contracts',
      'messages',
    ]) {
      expect(
        calls.some((c) => c.table === table && c.method === 'eq' && c.args[1] === contactId),
      ).toBe(true);
    }
  });

  it('exporta aunque el registro en audit_log sea rechazado (no bloquea)', async () => {
    results.set('audit_log', { default: { data: null, error: { message: 'RLS' } } });
    const { exportData, auditLogged } = await exportContactData(companyId, contactId, userId);
    expect(exportData.contactId).toBe(contactId);
    expect(auditLogged).toBe(false);
  });

  it('anonimiza y verifica que los datos personales quedaron enmascarados', async () => {
    results.set('contacts', {
      maybeSingle: {
        data: {
          ...contactRow,
          full_name: 'Cliente anonimizado',
          cpf: null,
          email: null,
          phone: null,
          whatsapp: null,
          status: 'archived',
          contact_profiles: [{ role: 'owner' }],
        },
        error: null,
      },
      default: { data: null, error: null },
    });
    const anonymized = await anonymizeContactAndVerify(companyId, contactId, userId);
    expect(anonymized.full_name).toBe('Cliente anonimizado');
    expect(anonymized.status).toBe('archived');
    expect(calls.some((c) => c.table === 'contacts' && c.method === 'update')).toBe(true);
    expect(calls.some((c) => c.table === 'contact_interactions' && c.method === 'insert')).toBe(
      true,
    );
  });

  it('no afirma la anonimización si la verificación encuentra datos personales', async () => {
    // getContact devuelve el contacto SIN anonimizar tras el update.
    results.set('contacts', {
      maybeSingle: { data: contactRow, error: null },
      default: { data: null, error: null },
    });
    await expect(anonymizeContactAndVerify(companyId, contactId, userId)).rejects.toThrow(
      'no se verificó',
    );
  });
});
