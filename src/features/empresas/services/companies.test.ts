import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assignRole,
  listCompanyMembers,
  listCompanyRoles,
  removeRole,
  updateCompany,
  updateMemberStatus,
} from './companies';

/**
 * Complemento §28 (uma só imobiliária): a criação de empresas saiu da
 * interface, das rotas e deste serviço — os testes antigos de
 * createCompanyWithAdminProfile foram substituídos pela cobertura do
 * que o serviço continua fazendo (editar a empresa existente, membros
 * e perfis), que antes não tinha testes.
 */

const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
  }),
}));

/**
 * Construtor de consultas encadeáveis do Supabase (insert/select/eq/
 * order...). Cada tabela resolve com o resultado configurado em
 * `results`; todas as chamadas ficam registradas em `calls`.
 */
interface TableResult {
  default?: { data: unknown; error: unknown };
}

interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
const results = new Map<string, TableResult>();

function makeBuilder(table: string): Chainable {
  const builder = {} as Chainable;
  for (const method of ['insert', 'select', 'update', 'delete', 'eq', 'order'] as const) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ table, method, args });
      return builder;
    };
  }
  // Como o cliente real do Supabase, o construtor é "thenable".
  builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
    const result = results.get(table)?.default ?? { data: null, error: null };
    return Promise.resolve(result).then((value) => {
      resolve(value);
      return value;
    });
  };
  return builder;
}

beforeEach(() => {
  calls.length = 0;
  results.clear();
  mockFrom.mockImplementation((table: string) => makeBuilder(table));
});

describe('updateCompany (dados da empresa existente)', () => {
  it('atualiza só os campos enviados, na empresa indicada', async () => {
    await updateCompany('comp-1', { trade_name: 'Mariel López', creci_juridico: 'CRECI-J 1' });

    expect(calls).toContainEqual({
      table: 'companies',
      method: 'update',
      args: [{ trade_name: 'Mariel López', creci_juridico: 'CRECI-J 1' }],
    });
    expect(calls).toContainEqual({ table: 'companies', method: 'eq', args: ['id', 'comp-1'] });
    // Nunca insere uma empresa nova (§28).
    expect(calls.some((c) => c.method === 'insert')).toBe(false);
  });

  it('propaga o erro do banco', async () => {
    results.set('companies', { default: { data: null, error: { message: 'sem permissão' } } });
    await expect(updateCompany('comp-1', { email: 'a@b.com' })).rejects.toThrow('sem permissão');
  });
});

describe('listCompanyMembers', () => {
  it('junta perfis e papéis por usuário, ignorando papéis nulos', async () => {
    results.set('profiles', {
      default: {
        data: [
          { id: 'user-1', company_id: 'comp-1', full_name: 'Ana' },
          { id: 'user-2', company_id: 'comp-1', full_name: 'Beto' },
        ],
        error: null,
      },
    });
    results.set('user_roles', {
      default: {
        data: [
          { user_id: 'user-1', roles: { id: 'role-admin', name: 'administrador' } },
          { user_id: 'user-1', roles: { id: 'role-broker', name: 'corredor' } },
          { user_id: 'user-2', roles: null },
        ],
        error: null,
      },
    });

    const members = await listCompanyMembers('comp-1');

    expect(members).toHaveLength(2);
    expect(members[0].roles.map((r) => r.name)).toEqual(['administrador', 'corredor']);
    expect(members[1].roles).toEqual([]);
    expect(calls).toContainEqual({
      table: 'profiles',
      method: 'eq',
      args: ['company_id', 'comp-1'],
    });
  });

  it('propaga o erro ao listar perfis', async () => {
    results.set('profiles', { default: { data: null, error: { message: 'falha' } } });
    await expect(listCompanyMembers('comp-1')).rejects.toThrow('falha');
  });
});

describe('listCompanyRoles', () => {
  it('lista os perfis da empresa ordenados por nome', async () => {
    results.set('roles', {
      default: { data: [{ id: 'r1', name: 'administrador' }], error: null },
    });
    await expect(listCompanyRoles('comp-1')).resolves.toEqual([
      { id: 'r1', name: 'administrador' },
    ]);
    expect(calls).toContainEqual({ table: 'roles', method: 'order', args: ['name'] });
  });
});

describe('assignRole / removeRole / updateMemberStatus', () => {
  it('assignRole insere o vínculo com quem atribuiu', async () => {
    await assignRole('comp-1', 'user-2', 'role-broker', 'user-1');
    expect(calls).toContainEqual({
      table: 'user_roles',
      method: 'insert',
      args: [
        { company_id: 'comp-1', user_id: 'user-2', role_id: 'role-broker', assigned_by: 'user-1' },
      ],
    });
  });

  it('removeRole apaga só o vínculo indicado', async () => {
    await removeRole('comp-1', 'user-2', 'role-broker');
    expect(calls.filter((c) => c.method === 'eq').map((c) => c.args)).toEqual([
      ['company_id', 'comp-1'],
      ['user_id', 'user-2'],
      ['role_id', 'role-broker'],
    ]);
  });

  it('updateMemberStatus altera o status sem apagar o perfil', async () => {
    await updateMemberStatus('user-2', 'suspended');
    expect(calls).toContainEqual({
      table: 'profiles',
      method: 'update',
      args: [{ status: 'suspended' }],
    });
    expect(calls.some((c) => c.method === 'delete')).toBe(false);
  });

  it('propaga erros de escrita', async () => {
    results.set('user_roles', { default: { data: null, error: { message: 'duplicado' } } });
    await expect(assignRole('comp-1', 'user-2', 'role-broker', 'user-1')).rejects.toThrow(
      'duplicado',
    );
  });
});
