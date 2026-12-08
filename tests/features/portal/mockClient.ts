import { vi } from 'vitest';

/**
 * Mock del cliente de Supabase para los tests del portal.
 * Sigue el patrón de tests/features/inmuebles/mockClient.ts: constructor
 * encadenable (insert/select/update/eq/...) que registra las llamadas
 * en `calls` y resuelve con lo configurado en `results` por tabla.
 * Añade `rpc` (record_listing_event, portal_visit_broker,
 * company_public_contact) y `storage.from().createSignedUrl`, que
 * usa el servicio público para las fotos.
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
    rpc: ReturnType<typeof vi.fn>;
    storage: { from: (bucket: string) => { createSignedUrl: ReturnType<typeof vi.fn> } };
  };
  calls: CallRecord[];
  rpcCalls: Array<{ fn: string; args: unknown }>;
  results: Map<string, TableResult>;
  rpcResults: Map<string, { data: unknown; error: unknown }>;
  mockFrom: ReturnType<typeof vi.fn>;
  mockRpc: ReturnType<typeof vi.fn>;
  storageCreateSignedUrl: ReturnType<typeof vi.fn>;
}

export function createMockSupabase(): MockSupabase {
  const calls: CallRecord[] = [];
  const rpcCalls: Array<{ fn: string; args: unknown }> = [];
  const results = new Map<string, TableResult>();
  const rpcResults = new Map<string, { data: unknown; error: unknown }>();

  const storageCreateSignedUrl = vi.fn(async (..._args: unknown[]) => ({
    data: { signedUrl: 'https://firmada.ejemplo/foto.jpg' },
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

  const mockFrom = vi.fn((table: string) => makeBuilder(table));
  const mockRpc = vi.fn(async (fn: string, args: unknown) => {
    rpcCalls.push({ fn, args });
    return rpcResults.get(fn) ?? { data: null, error: null };
  });

  const client = {
    from: mockFrom,
    rpc: mockRpc,
    storage: { from: (_bucket: string) => ({ createSignedUrl: storageCreateSignedUrl }) },
  };

  return { client, calls, rpcCalls, results, rpcResults, mockFrom, mockRpc, storageCreateSignedUrl };
}

/** El mock listo para `vi.mock('@/lib/supabase')` en cada test. */
export const mockSupabase = createMockSupabase();

/** Busca las llamadas a un método de una tabla (p. ej. insert en contacts). */
export function callsTo(
  mock: MockSupabase,
  table: string,
  method: string,
): CallRecord[] {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}
