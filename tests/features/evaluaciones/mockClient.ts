import { vi } from 'vitest';

/**
 * Auxiliar para testar os serviços de avaliações com o cliente de
 * Supabase simulado (Etapa 10).
 *
 * Continua o padrão de tests/features/contratos/mockClient.ts: um
 * construtor de consultas encadeáveis (insert/select/update/delete/
 * eq/neq/in/gte/lte/ilike/is/or/order/limit/single/maybeSingle...)
 * onde cada tabela resolve com o resultado que se lhe configure em
 * `results` e todas as chamadas ficam registradas em `calls`.
 *
 * Este arquivo NÃO é um teste (não termina em .test.ts) e Vitest não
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
    // Como o cliente real de Supabase, o construtor é "thenable".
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
