import { vi } from 'vitest';

/**
 * Mock del cliente de Supabase para los tests de finanzas.
 * Sigue el patrón de tests/features/reparaciones/mockClient.ts:
 * constructor encadenable (insert/select/update/upsert/eq/is/...)
 * que registra las llamadas en `calls` y resuelve con lo configurado
 * en `results` por tabla.
 *
 * Añade `is` (usado por la conciliación para buscar enlaces
 * pendientes) y `upsert` (usado por recalculateMonthlyResult).
 */

export interface TableResult {
  single?: { data: unknown; error: unknown };
  maybeSingle?: { data: unknown; error: unknown };
  default?: { data: unknown; error: unknown };
}

export interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  upsert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  neq: (...args: unknown[]) => Chainable;
  is: (...args: unknown[]) => Chainable;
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
}

export function createMockSupabase(): MockSupabase {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const results = new Map<string, TableResult>();

  function makeBuilder(table: string): Chainable {
    const record = (method: string, args: unknown[]) => {
      calls.push({ table, method, args });
    };
    const builder = {} as Chainable;
    for (const method of [
      'insert',
      'upsert',
      'select',
      'update',
      'delete',
      'eq',
      'neq',
      'is',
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
      from: (_bucket: string) => ({}),
    },
    auth: { getUser: vi.fn(async () => ({ data: { user: null }, error: null })) },
  };

  return { client, calls, results, mockFrom };
}

/** Singleton para los tests: se crea al importar este módulo. */
export const mockSupabase: MockSupabase = createMockSupabase();

/** Busca las llamadas a un método de una tabla (p. ej. insert en financial_transactions). */
export function callsTo(
  mock: MockSupabase,
  table: string,
  method: string,
): Array<{ table: string; method: string; args: unknown[] }> {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}
