import { vi } from 'vitest';

/**
 * Ayudante para probar los servicios de pericias con el cliente de
 * Supabase simulado (Etapa 11).
 *
 * Sigue el patrón de tests/features/mockSupabase.ts y de
 * tests/features/contratos/mockClient.ts: un constructor de consultas
 * encadenables (insert/select/update/delete/eq/or/order/limit/not/
 * single/maybeSingle...) donde cada tabla resuelve con el resultado que
 * se le configure en `results` y todas las llamadas quedan registradas
 * en `calls`. Además simula Storage (upload/createSignedUrl/remove) con
 * un comportamiento configurable por prueba.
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

export interface StorageCall {
  bucket: string;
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
  not: (...args: unknown[]) => Chainable;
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
  storageFrom: ReturnType<typeof vi.fn>;
  storageCalls: StorageCall[];
  /** Error que devuelve el próximo upload (null = éxito). */
  storageBehavior: { uploadError: unknown; signedUrl: string | null };
}

export function makeMockSupabase(): MockSupabase {
  const calls: CallRecord[] = [];
  const results = new Map<string, TableResult>();
  const storageCalls: StorageCall[] = [];
  const storageBehavior: { uploadError: unknown; signedUrl: string | null } = {
    uploadError: null,
    signedUrl: 'https://example.invalid/firmado.pdf',
  };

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
      'not',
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
  const storageFrom = vi.fn((bucket: string) => ({
    upload: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ bucket, method: 'upload', args });
      if (storageBehavior.uploadError) return { data: null, error: storageBehavior.uploadError };
      return { data: { path: 'documento.pdf' }, error: null };
    }),
    createSignedUrl: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ bucket, method: 'createSignedUrl', args });
      return { data: { signedUrl: storageBehavior.signedUrl }, error: null };
    }),
    remove: vi.fn(async (...args: unknown[]) => {
      storageCalls.push({ bucket, method: 'remove', args });
      return { data: null, error: null };
    }),
  }));

  return { calls, results, from, storageFrom, storageCalls, storageBehavior };
}
