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
 * Construtor de consultas encadeáveis do Supabase (mesmo padrão de
 * src/features/empresas/services/companies.test.ts). Cada tabela resolve
 * com o resultado configurado em `results`; todas as chamadas ficam
 * registradas em `calls`.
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
  full_name: 'Maria de Teste',
  cpf: '123.456.789-00',
  cnpj: null,
  rg: null,
  birth_date: null,
  marital_status: null,
  profession: null,
  phone: '+55 67 99999-0000',
  whatsapp: null,
  email: 'maria@exemplo.invalid',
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

describe('createContact (cadastro de cliente, Etapa 3)', () => {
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

  it('cria o contato na empresa com status prospect e registra seus perfis', async () => {
    const created = await createContact('comp-1', {
      type: 'person',
      fullName: 'Maria de Teste',
      cpf: '123.456.789-00',
      email: 'maria@exemplo.invalid',
      origin: 'referral',
      roles: ['owner', 'seller'],
    });

    expect(created.id).toBe('contact-1');

    const contactInsert = calls.find((c) => c.table === 'contacts' && c.method === 'insert');
    expect(contactInsert?.args[0]).toMatchObject({
      company_id: 'comp-1',
      type: 'person',
      full_name: 'Maria de Teste',
      cpf: '123.456.789-00',
      status: 'prospect',
    });

    // Os perfis são inseridos em contact_profiles com company_id e contact_id.
    const profilesInsert = calls.find(
      (c) => c.table === 'contact_profiles' && c.method === 'insert',
    );
    expect(profilesInsert?.args[0]).toEqual([
      { company_id: 'comp-1', contact_id: 'contact-1', role: 'owner' },
      { company_id: 'comp-1', contact_id: 'contact-1', role: 'seller' },
    ]);
  });

  it('propaga o erro se o cadastro falhar (ex.: CPF duplicado na empresa)', async () => {
    results.set('contacts', {
      single: { data: null, error: { message: 'duplicate key value violates unique constraint' } },
    });
    await expect(
      createContact('comp-1', { type: 'person', fullName: 'X', roles: [] }),
    ).rejects.toThrow('duplicate key');
    // Sem contato, nenhum perfil é registrado.
    expect(calls.some((c) => c.table === 'contact_profiles')).toBe(false);
  });
});

describe('listContacts (busca e filtros)', () => {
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

  it('busca por nome/e-mail/CPF com ilike e filtra por status', async () => {
    const found = await listContacts('comp-1', { search: 'Maria', status: 'prospect' });
    expect(found).toHaveLength(1);
    expect(found[0].roles).toEqual(['owner']);

    const orCall = calls.find((c) => c.table === 'contacts' && c.method === 'or');
    expect(String(orCall?.args[0])).toContain('full_name.ilike.%Maria%');
    const statusCall = calls.find(
      (c) => c.table === 'contacts' && c.method === 'eq' && c.args[0] === 'status',
    );
    expect(statusCall?.args[1]).toBe('prospect');
  });

  it('filtra por perfil consultando contact_profiles e restringindo os ids', async () => {
    const found = await listContacts('comp-1', { role: 'owner' });
    expect(found).toHaveLength(1);
    const profilesEq = calls.find(
      (c) => c.table === 'contact_profiles' && c.method === 'eq' && c.args[0] === 'role',
    );
    expect(profilesEq?.args[1]).toBe('owner');
    const inCall = calls.find((c) => c.table === 'contacts' && c.method === 'in');
    expect(inCall?.args).toEqual(['id', ['contact-1']]);
  });

  it('retorna vazio sem consultar contacts se nenhum contato tiver esse perfil', async () => {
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

  it('lê um contato da empresa com seus perfis', async () => {
    const contact = await getContact('comp-1', 'contact-1');
    expect(contact?.full_name).toBe('Maria de Teste');
    expect(contact?.roles).toEqual(['owner']);
    const eqCompany = calls.find(
      (c) => c.table === 'contacts' && c.method === 'eq' && c.args[0] === 'company_id',
    );
    expect(eqCompany?.args[1]).toBe('comp-1');
  });

  it('atualiza os dados e sincroniza os perfis quando roles é passado', async () => {
    const updated = await updateContact('comp-1', 'contact-1', {
      phone: '+55 67 98888-1111',
      roles: ['buyer'],
    });
    expect(updated.phone).toBeDefined();
    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toMatchObject({ phone: '+55 67 98888-1111' });
    // Sincronização: apaga os perfis anteriores e cria os novos.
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

describe('consentimento LGPD (registrar e revogar)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', { default: { data: null, error: null } });
    results.set('contact_interactions', { default: { data: null, error: null } });
  });

  it('registrar: salva data e origem no contato e uma nota no histórico', async () => {
    await grantConsent('comp-1', 'contact-1', 'user-1', 'formulário presencial');

    const updateCall = calls.find((c) => c.table === 'contacts' && c.method === 'update');
    expect(updateCall?.args[0]).toMatchObject({
      consent_lgpd_source: 'formulário presencial',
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
      subject: 'Consentimento LGPD registrado',
    });
    expect(String((noteInsert?.args[0] as Record<string, unknown>).notes)).toContain(
      'formulário presencial',
    );
  });

  it('revogar: limpa data e origem e registra a revogação com data e usuário', async () => {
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
      subject: 'Consentimento LGPD revogado',
    });
  });
});

describe('anonymizeContact (anonimização LGPD)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockFrom.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));
    results.set('contacts', { default: { data: null, error: null } });
    results.set('contact_interactions', { default: { data: null, error: null } });
  });

  it('mascara os dados pessoais, arquiva e deixa registro, sem tocar nos registros vinculados', async () => {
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

    // Nada vinculado é apagado: nem perfis, nem interações, nem tarefas.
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
