import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCompanyWithAdminProfile, joinCompany } from './companies';
import type { Company } from '@/types/database';

const mockRpc = vi.fn();
const mockAuthGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    auth: { getUser: (...args: unknown[]) => mockAuthGetUser(...args) },
    from: (table: string) => mockFrom(table),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

/**
 * Construtor de consultas encadeáveis do Supabase (insert/select/eq/
 * single/maybeSingle...). Cada tabela resolve com o resultado que for
 * configurado em `results`; todas as chamadas ficam registradas em
 * `calls` para verificar a ordem e os dados enviados.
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
  for (const method of ['insert', 'select', 'update', 'delete', 'eq', 'order'] as const) {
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
  // Como o cliente real do Supabase, o construtor é "thenable": ao
  // fazer `await builder`, ele resolve com o resultado padrão da
  // tabela (ex.: um insert sem .select()).
  builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
    const result = results.get(table)?.default ?? { data: null, error: null };
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  };
  return builder;
}

const DEMO_COMPANY = {
  id: 'comp-1',
  legal_name: 'Imobiliária Demo LTDA',
  email: 'demo@example.com',
  status: 'active',
} as Company;

describe('createCompanyWithAdminProfile (cadastro de empresa, Etapa 2)', () => {
  beforeEach(() => {
    calls.length = 0;
    results.clear();
    mockRpc.mockReset();
    mockAuthGetUser.mockReset();
    mockFrom.mockImplementation((table: string) => makeBuilder(table));

    mockAuthGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-1',
          email: 'ana@example.com',
          user_metadata: { full_name: 'Ana Administradora' },
        },
      },
    });
    results.set('companies', {
      default: { data: null, error: null },
      single: { data: DEMO_COMPANY, error: null },
    });
    results.set('profiles', { default: { data: null, error: null } });
    results.set('roles', { single: { data: { id: 'role-admin' }, error: null } });
    results.set('user_roles', { default: { data: null, error: null } });
    mockRpc.mockResolvedValue({ error: null });
  });

  it('cria empresa, perfil, semeia perfis e atribui administrador, nessa ordem', async () => {
    const company = await createCompanyWithAdminProfile({
      legalName: 'Imobiliária Demo LTDA',
      email: 'demo@example.com',
    });

    expect(company).toEqual(DEMO_COMPANY);

    // 1. Empresa criada com os dados do formulário.
    const companyInsert = calls.find((c) => c.table === 'companies' && c.method === 'insert');
    expect(companyInsert?.args[0]).toMatchObject({
      legal_name: 'Imobiliária Demo LTDA',
      email: 'demo@example.com',
      status: 'active',
    });

    // 2. Perfil do criador em sua empresa, com status ativo. O id da
    // empresa é gerado no cliente (INSERT sem RETURNING por RLS).
    const insertedId = (companyInsert?.args[0] as { id: string }).id;
    expect(insertedId).toBeTruthy();
    const profileInsert = calls.find((c) => c.table === 'profiles' && c.method === 'insert');
    expect(profileInsert?.args[0]).toMatchObject({
      id: 'user-1',
      company_id: insertedId,
      full_name: 'Ana Administradora',
      email: 'ana@example.com',
      status: 'active',
    });

    // 3. Semeadura dos 5 perfis do sistema.
    expect(mockRpc).toHaveBeenCalledWith('seed_system_roles', { p_company_id: insertedId });

    // 4. Atribuição do perfil administrador ao criador.
    const roleInsert = calls.find((c) => c.table === 'user_roles' && c.method === 'insert');
    expect(roleInsert?.args[0]).toMatchObject({
      company_id: insertedId,
      user_id: 'user-1',
      role_id: 'role-admin',
      assigned_by: 'user-1',
    });
  });

  it('falha se não houver sessão autenticada', async () => {
    mockAuthGetUser.mockResolvedValue({ data: { user: null } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('Não há sessão autenticada.');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('propaga o erro se a criação da empresa falhar', async () => {
    results.set('companies', { default: { data: null, error: { message: 'CNPJ duplicado' } } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('CNPJ duplicado');
    // Sem empresa, não se cria perfil nem se semeiam perfis.
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('propaga o erro se a criação do perfil falhar', async () => {
    results.set('profiles', { default: { data: null, error: { message: 'perfil inválido' } } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('perfil inválido');
    // Sem perfil, não se semeiam perfis nem se atribui administrador.
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('joinCompany (entrar com convite)', () => {
  it('chama a função join_company com o identificador informado', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await joinCompany('comp-1');
    expect(mockRpc).toHaveBeenCalledWith('join_company', { p_company_id: 'comp-1' });
  });

  it('propaga o erro da função (empresa inexistente, já tem perfil...)', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'a empresa não existe' } });
    await expect(joinCompany('comp-inexistente')).rejects.toThrow('a empresa não existe');
  });
});
