import { vi } from 'vitest';

/**
 * Mock del cliente de Supabase para los tests de reparaciones.
 * Sigue el patrón de tests/features/inmuebles/mockClient.ts:
 * constructor encadenable (insert/select/update/eq/...) que registra
 * las llamadas en `calls` y resuelve con lo configurado en `results`
 * por tabla, más un Storage simulado (upload / remove /
 * createSignedUrl).
 */

export interface TableResult {
  single?: { data: unknown; error: unknown };
  maybeSingle?: { data: unknown; error: unknown };
  default?: { data: unknown; error: unknown };
}

export interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  neq: (...args: unknown[]) => Chainable;
  ilike: (...args: unknown[]) => Chainable;
  gte: (...args: unknown[]) => Chainable;
  lte: (...args: unknown[]) => Chainable;
  or: (...args: unknown[]) => Chainable;
  in: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  maybeSingle: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

export interface MockSupabase {
  client: {
    from: ReturnType<typeof vi.fn>;
    storage: { from: (bucket: string) => Record<string, unknown> };
    auth: { getUser: ReturnType<typeof vi.fn> };
  };
  calls: Array<{ table: string; method: string; args: unknown[] }>;
  results: Map<string, TableResult>;
  mockFrom: ReturnType<typeof vi.fn>;
  storageUpload: ReturnType<typeof vi.fn>;
  storageRemove: ReturnType<typeof vi.fn>;
  storageCreateSignedUrl: ReturnType<typeof vi.fn>;
}

export function createMockSupabase(): MockSupabase {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const results = new Map<string, TableResult>();

  const storageUpload = vi.fn(async (..._args: unknown[]) => ({
    data: { path: 'x/documento.pdf' },
    error: null,
  }));
  const storageRemove = vi.fn(async (..._args: unknown[]) => ({ data: null, error: null }));
  const storageCreateSignedUrl = vi.fn(async (..._args: unknown[]) => ({
    data: { signedUrl: 'https://firmada.ejemplo/documento.pdf' },
    error: null,
  }));

  function makeBuilder(table: string): Chainable {
    const record = (method: string, args: unknown[]) => {
      calls.push({ table, method, args });
    };
    const builder = {} as Chainable;
    for (const method of [
      'insert',
      'select',
      'update',
      'delete',
      'eq',
      'neq',
      'ilike',
      'gte',
      'lte',
      'or',
      'in',
      'order',
    ] as const) {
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

  const mockFrom = vi.fn((table: string) => makeBuilder(table));

  const client = {
    from: mockFrom,
    storage: {
      from: (_bucket: string) => ({
        upload: (...args: unknown[]) => storageUpload(...args),
        remove: (...args: unknown[]) => storageRemove(...args),
        createSignedUrl: (...args: unknown[]) => storageCreateSignedUrl(...args),
      }),
    },
    auth: { getUser: vi.fn(async () => ({ data: { user: null }, error: null })) },
  };

  return {
    client,
    calls,
    results,
    mockFrom,
    storageUpload,
    storageRemove,
    storageCreateSignedUrl,
  };
}

/** Singleton para los tests: se crea al importar este módulo. */
export const mockSupabase: MockSupabase = createMockSupabase();

/** Busca las llamadas a un método de una tabla (p. ej. insert en repair_projects). */
export function callsTo(
  mock: MockSupabase,
  table: string,
  method: string,
): Array<{ table: string; method: string; args: unknown[] }> {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}
