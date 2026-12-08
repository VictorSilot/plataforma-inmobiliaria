import { vi } from 'vitest';

/**
 * Ayudante para probar los servicios de evaluaciones con el cliente de
 * Supabase simulado (Etapa 10).
 *
 * Sigue el patrón de tests/features/contratos/mockClient.ts: un
 * constructor de consultas encadenables (insert/select/update/delete/
 * eq/neq/in/gte/lte/ilike/is/or/order/limit/single/maybeSingle...)
 * donde cada tabla resuelve con el resultado que se le configure en
 * `results` y todas las llamadas quedan registradas en `calls`.
 *
 * Este archivo NO es una prueba (no termina en .test.ts) y Vitest no
 * lo ejecuta como tal.
 */

export interface TableResult {
  single?: { data: unknown; error: unknown };
  maybeSingle?: { data: unknown; error: unknown };
  default?: { data: unknown; error: unknown };
}

export interface CallRecord {
  table: string;
  method: string;
  args: unknown[];
}

export interface Chainable {
  insert: (...args: unknown[]) => Chainable;
  select: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  delete: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  neq: (...args: unknown[]) => Chainable;
  in: (...args: unknown[]) => Chainable;
  gte: (...args: unknown[]) => Chainable;
  lte: (...args: unknown[]) => Chainable;
  ilike: (...args: unknown[]) => Chainable;
  is: (...args: unknown[]) => Chainable;
  or: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  limit: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  maybeSingle: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

export interface MockSupabase {
  calls: CallRecord[];
  results: Map<string, TableResult>;
  from: ReturnType<typeof vi.fn>;
}

export function makeMockSupabase(): MockSupabase {
  const calls: CallRecord[] = [];
  const results = new Map<string, TableResult>();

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
      'in',
      'gte',
      'lte',
      'ilike',
      'is',
      'or',
      'order',
      'limit',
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
    // Como el cliente real de Supabase, el constructor es "thenable".
    builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
      const result = results.get(table)?.default ?? { data: null, error: null };
      return Promise.resolve(result).then((value) => {
        resolve(value);
        return value;
      });
    };
    return builder;
  }

  const from = vi.fn((table: string) => makeBuilder(table));

  return { calls, results, from };
}
