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
 * Constructor de consultas encadenables de Supabase (insert/select/eq/
 * single/maybeSingle...). Cada tabla resuelve con el resultado que se le
 * configure en `results`; todas las llamadas quedan registradas en
 * `calls` para verificar el orden y los datos enviados.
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
  // Como el cliente real de Supabase, el constructor es "thenable": al
  // hacer `await builder` resuelve con el resultado por defecto de la
  // tabla (p. ej. un insert sin .select()).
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
  legal_name: 'Inmobiliaria Demo LTDA',
  email: 'demo@example.com',
  status: 'active',
} as Company;

describe('createCompanyWithAdminProfile (alta de empresa, Etapa 2)', () => {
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

  it('crea empresa, perfil, siembra roles y asigna administrador, en ese orden', async () => {
    const company = await createCompanyWithAdminProfile({
      legalName: 'Inmobiliaria Demo LTDA',
      email: 'demo@example.com',
    });

    expect(company).toEqual(DEMO_COMPANY);

    // 1. Empresa creada con los datos del formulario.
    const companyInsert = calls.find((c) => c.table === 'companies' && c.method === 'insert');
    expect(companyInsert?.args[0]).toMatchObject({
      legal_name: 'Inmobiliaria Demo LTDA',
      email: 'demo@example.com',
      status: 'active',
    });

    // 2. Perfil del creador en su empresa, con estado activo. El id de
    // empresa se genera en el cliente (INSERT sin RETURNING por RLS).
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

    // 3. Siembra de los 5 roles del sistema.
    expect(mockRpc).toHaveBeenCalledWith('seed_system_roles', { p_company_id: insertedId });

    // 4. Asignación del rol administrador al creador.
    const roleInsert = calls.find((c) => c.table === 'user_roles' && c.method === 'insert');
    expect(roleInsert?.args[0]).toMatchObject({
      company_id: insertedId,
      user_id: 'user-1',
      role_id: 'role-admin',
      assigned_by: 'user-1',
    });
  });

  it('falla si no hay sesión autenticada', async () => {
    mockAuthGetUser.mockResolvedValue({ data: { user: null } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('No hay sesión autenticada.');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('propaga el error si la creación de la empresa falla', async () => {
    results.set('companies', { default: { data: null, error: { message: 'CNPJ duplicado' } } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('CNPJ duplicado');
    // Sin empresa no se crea perfil ni se siembran roles.
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('propaga el error si la creación del perfil falla', async () => {
    results.set('profiles', { default: { data: null, error: { message: 'perfil inválido' } } });
    await expect(
      createCompanyWithAdminProfile({ legalName: 'X', email: 'x@example.com' }),
    ).rejects.toThrow('perfil inválido');
    // Sin perfil no se siembran roles ni se asigna administrador.
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('joinCompany (unirse con invitación)', () => {
  it('llama a la función join_company con el identificador dado', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await joinCompany('comp-1');
    expect(mockRpc).toHaveBeenCalledWith('join_company', { p_company_id: 'comp-1' });
  });

  it('propaga el error de la función (empresa inexistente, ya tiene perfil...)', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'la empresa no existe' } });
    await expect(joinCompany('comp-inexistente')).rejects.toThrow('la empresa no existe');
  });
});
