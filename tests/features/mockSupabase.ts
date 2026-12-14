import { vi } from 'vitest';

/**
 * Ayudante para probar servicios que usan el cliente de Supabase
 * (Etapas 3–5).
 *
 * Sigue el patrón de src/features/empresas/services/companies.test.ts:
 * un constructor de consultas encadenables (insert/select/eq/in/order/
 * single/maybeSingle...) donde cada tabla resuelve con el resultado que
 * se le configure en `results` y todas las llamadas quedan registradas
 * en `calls`.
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
  order: (...args: unknown[]) => Chainable;
  limit: (...args: unknown[]) => Chainable;
  range: (...args: unknown[]) => Chainable;
  single: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  maybeSingle: (...args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
  then: (
    resolve: (value: { data: unknown; error: unknown }) => void,
  ) => Promise<{ data: unknown; error: unknown }>;
}

export function makeChainableBuilder(
  table: string,
  calls: CallRecord[],
  results: Map<string, TableResult>,
): Chainable {
  const record = (method: string, args: unknown[]) => {
    calls.push({ table, method, args });
  };
  const builder = {} as Chainable;
  for (const method of ['insert', 'select', 'update', 'delete', 'eq', 'neq', 'in', 'gte', 'lte', 'order', 'limit', 'range'] as const) {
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

/** Crea un mock de `from` listo para usar con `vi.mock('@/lib/supabase')`. */
export function createMockFrom(calls: CallRecord[], results: Map<string, TableResult>) {
  return vi.fn((table: string) => makeChainableBuilder(table, calls, results));
}
