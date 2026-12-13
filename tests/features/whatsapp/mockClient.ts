import { vi } from 'vitest';

/**
 * Auxiliar para testar os serviços de WhatsApp (Etapa 14) com o cliente do
 * Supabase simulado.
 *
 * Segue o padrão de tests/features/mockSupabase.ts e de
 * tests/features/pericias/mockClient.ts: um construtor de consultas
 * encadeáveis (insert/select/update/delete/eq/or/order/limit/not/
 * single/maybeSingle...) em que cada tabela resolve com o resultado que
 * lhe for configurado em `results` e todas as chamadas ficam registradas
 * em `calls`. Além disso simula o Storage (upload/createSignedUrl/remove) com
 * um comportamento configurável por teste.
 *
 * Este arquivo NÃO é um teste (não termina em .test.ts) e o Vitest não
 * o executa como tal.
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
  /** Erro que o próximo upload retorna (null = sucesso). */
  storageBehavior: { uploadError: unknown; signedUrl: string | null };
}

export function makeMockSupabase(): MockSupabase {
  const calls: CallRecord[] = [];
  const results = new Map<string, TableResult>();
  const storageCalls: StorageCall[] = [];
  const storageBehavior: { uploadError: unknown; signedUrl: string | null } = {
    uploadError: null,
    signedUrl: 'https://example.invalid/assinado.pdf',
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
