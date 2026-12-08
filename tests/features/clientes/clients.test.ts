import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anonymizeContact,
  createContact,
  getContact,
  grantConsent,
  listContacts,
  revokeConsent,
  updateContact,
} from '../../../src/features/clientes/services/contacts';

const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: { from: () => ({ upload: vi.fn(), createSignedUrl: vi.fn(), remove: vi.fn() }) },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

/**
 * Constructor de consultas encadenables de Supabase (mismo patrón que
 * src/features/empresas/services/companies.test.ts). Cada tabla resuelve
 * con el resultado configurado en `results`; todas las llamadas quedan
 * registradas en `calls`.
 */
interface TableResult {
  single?: { data: unknown; error: unknown };
  maybeSingle?: { data: unknown; error: unknown };
  default?: { data: unknown; error: unknown };
}

interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  or: (...args: unknown[]) => Chainable;
  in: (...args: unknown[]) => Chainable;
  not: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  maybeSingle: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
const results = new Map<string, TableResult>();

function makeBuilder(table: string): Chainable {
  const record = (method: string, args: unknown[]) => {
    calls.push({ table, method, args });
  };
  const builder = {} as Chainable;
  for (const method of ['insert', 'select', 'update', 'delete', 'eq', 'or', 'in', 'not', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      record(method, args);
      return builder;
    };
  }
  builder.single = async (...args: unknown[]) => {
    record('single', args);
    return results.get(table)?.single ?? { data: null, error: null };
  };
  builder.maybeSingle = async (...args: unknown[]) => {
    record('maybeSingle', args);
    return results.get(table)?.maybeSingle ?? { data: null, error: null };
  };
  builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
    const result = results.get(table)?.default ?? { data: null, error: null };
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  };
  return builder;
}

const DEMO_CONTACT = {
  id: 'contact-1',
  company_id: 'comp-1',
  type: 'person',
  full_name: 'María de Prueba',
  cpf: '123.456.789-00',
  cnpj: null,
  rg: null,
  birth_date: null,
  marital_status: null,
  profession: null,
  phone: '+55 67 99999-0000',
  whatsapp: null,
  email: 'maria@ejemplo.invalid',
  address_street: null,
  address_number: null,
  address_complement: null,
  address_neighborhood: null,
  address_city: 'Campo Grande',
  address_state: 'MS',
  address_zip_code: null,
  origin: 'referral',
  responsible_broker_id: null,
  status: 'prospect',
  consent_lgpd_at: null,
  consent_lgpd_source: null,
  notes: null,
  created_at: '2026-12-08T10:00:00.000Z',
  updated_at: '2026-12-08T10:00:00.000Z',
  contact_profiles: [{ id: 'cp-1', role: 'owner' }],
};

describe('createContact (alta de cliente, Etapa 3)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', {
      single: { data: DEMO_CONTACT, error: null },
      default: { data: null, error: null },
    });
    results.set('contact_profiles', { default: { data: null, error: null } });
    results.set('contact_interactions', { default: { data: null, error: null } });
  });

  it('crea el contacto en la empresa con estado prospect y registra sus papeles', async () => {
    const created = await createContact('comp-1', {
      type: 'person',
      fullName: 'María de Prueba',
      cpf: '123.456.789-00',
      email: 'maria@ejemplo.invalid',
      origin: 'referral',
      roles: ['owner', 'seller'],
    });

    expect(created.id).toBe('contact-1');

    const contactInsert = calls.find((c) => c.table === 'contacts' && c.method === 'insert');
    expect(contactInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      type: 'person',
      full_name: 'María de Prueba',
      cpf: '123.456.789-00',
      status: 'prospect',
    });

    // Los papeles se insertan en contact_profiles con company_id y contact_id.
    const profilesInsert = calls.find(
      (c) => c.table === 'contact_profiles' && c.method === 'insert',
    );
    expect(profilesInsert?.args[0]).toEqual([
      { company_id: 'comp-1', contact_id: 'contact-1', role: 'owner' },
      { company_id: 'comp-1', contact_id: 'contact-1', role: 'seller' },
    ]);
  });

  it('propaga el error si el alta falla (p. ej. CPF duplicado en la empresa)', async () => {
    results.set('contacts', {
      single: { data: null, error: { message: 'duplicate key value violates unique constraint' } },
    });
    await expect(
      createContact('comp-1', { type: 'person', fullName: 'X', roles: [] }),
    ).rejects.toThrow('duplicate key');
    // Sin contacto no se registran papeles.
    expect(calls.some((c) => c.table === 'contact_profiles')).toBe(false);
  });
});

describe('listContacts (búsqueda y filtros)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', {
      default: { data: [DEMO_CONTACT], error: null },
    });
    results.set('contact_profiles', {
      default: { data: [{ contact_id: 'contact-1' }], error: null },
    });
  });

  it('busca por nombre/correo/CPF con ilike y filtra por estado', async () => {
    const found = await listContacts('comp-1', { search: 'María', status: 'prospect' });
    expect(found).toHaveLength(1);
    expect(found[0].roles).toEqual(['owner']);

    const orCall = calls.find((c) => c.table === 'contacts' && c.method === 'or');
    expect(String(orCall?.args[0])).toContain('full_name.ilike.%María%');
    const statusCall = calls.find(
      (c) => c.table === 'contacts' && c.method === 'eq' && c.args[0] === 'status',
    );
    expect(statusCall?.args[1]).toBe('prospect');
  });

  it('filtra por papel consultando contact_profiles y restringiendo los ids', async () => {
    const found = await listContacts('comp-1', { role: 'owner' });
    expect(found).toHaveLength(1);
    const profilesEq = calls.find(
      (c) => c.table === 'contact_profiles' && c.method === 'eq' && c.args[0] === 'role',
    );
    expect(profilesEq?.args[1]).toBe('owner');
    const inCall = calls.find((c) => c.table === 'contacts' && c.method === 'in');
    expect(inCall?.args).toEqual(['id', ['contact-1']]);
  });

  it('devuelve vacío sin consultar contacts si ningún contacto tiene ese papel', async () => {
    results.set('contact_profiles', { default: { data: [], error: null } });
    const found = await listContacts('comp-1', { role: 'lawyer' });
    expect(found).toEqual([]);
    expect(calls.some((c) => c.table === 'contacts')).toBe(false);
  });
});

describe('getContact / updateContact', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', {
      single: { data: DEMO_CONTACT, error: null },
      maybeSingle: { data: DEMO_CONTACT, error: null },
      default: { data: null, error: null },
    });
    results.set('contact_profiles', { default: { data: null, error: null } });
  });

  it('lee un contacto de la empresa con sus papeles', async () => {
    const contact = await getContact('comp-1', 'contact-1');
    expect(contact?.full_name).toBe('María de Prueba');
    expect(contact?.roles).toEqual(['owner']);
    const eqCompany = calls.find(
      (c) => c.table === 'contacts' && c.method === 'eq' && c.args[0] === 'company_id',
    );
    expect(eqCompany?.args[1]).toBe('comp-1');
  });

  it('actualiza los datos y sincroniza los papeles cuando se pasan roles', async () => {
    const updated = await updateContact('comp-1', 'contact-1', {
      phone: '+55 67 98888-1111',
      roles: ['buyer'],
    });
    expect(updated.phone).toBeDefined();
    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toMatchObject({ phone: '+55 67 98888-1111' });
    // Sincronización: borra los papeles anteriores y crea los nuevos.
    expect(
      calls.some((c) => c.table === 'contact_profiles' && c.method === 'delete'),
    ).toBe(true);
    const profilesInsert = calls.find(
      (c) => c.table === 'contact_profiles' && c.method === 'insert',
    );
    expect(profilesInsert?.args[0]).toEqual([
      { company_id: 'comp-1', contact_id: 'contact-1', role: 'buyer' },
    ]);
  });
});

describe('consentimiento LGPD (registrar y revocar)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', { default: { data: null, error: null } });
    results.set('contact_interactions', { default: { data: null, error: null } });
  });

  it('registrar: guarda fecha y origen en el contacto y una nota en el historial', async () => {
    await grantConsent('comp-1', 'contact-1', 'user-1', 'formulario presencial');

    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toMatchObject({
      consent_lgpd_source: 'formulario presencial',
    });
    expect(typeof (updateCall?.args[0] as Record<string, unknown>).consent_lgpd_at).toBe(
      'string',
    );

    const noteInsert = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'insert',
    );
    expect(noteInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      user_id: 'user-1',
      type: 'note',
      subject: 'Consentimiento LGPD registrado',
    });
    expect(String((noteInsert?.args[0] as Record<string, unknown>).notes)).toContain(
      'formulario presencial',
    );
  });

  it('revocar: limpia fecha y origen y registra la revocación con fecha y usuario', async () => {
    await revokeConsent('comp-1', 'contact-1', 'user-1');

    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toEqual({
      consent_lgpd_at: null,
      consent_lgpd_source: null,
    });

    const noteInsert = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'insert',
    );
    expect(noteInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      user_id: 'user-1',
      type: 'note',
      subject: 'Consentimiento LGPD revocado',
    });
  });
});

describe('anonymizeContact (anonimización LGPD)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', { default: { data: null, error: null } });
    results.set('contact_interactions', { default: { data: null, error: null } });
  });

  it('enmascara los datos personales, archiva y deja constancia, sin tocar los registros vinculados', async () => {
    await anonymizeContact('comp-1', 'contact-1', 'user-1');

    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toMatchObject({
      full_name: 'Cliente anonimizado',
      cpf: null,
      cnpj: null,
      rg: null,
      birth_date: null,
      phone: null,
      whatsapp: null,
      email: null,
      address_street: null,
      address_city: null,
      consent_lgpd_at: null,
      consent_lgpd_source: null,
      notes: null,
      status: 'archived',
    });

    // No se borra nada vinculado: ni papeles, ni interacciones, ni tareas.
    expect(calls.some((c) => c.method === 'delete')).toBe(false);

    const noteInsert = calls.find(
      (c) => c.table === 'contact_interactions' && c.method === 'insert',
    );
    expect(noteInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      contact_id: 'contact-1',
      user_id: 'user-1',
      type: 'note',
      subject: 'Cliente anonimizado (LGPD)',
    });
  });
});
