import { vi } from 'vitest';
import {
  createMockFrom,
  type CallRecord,
  type TableResult,
} from '../mockSupabase';

/**
 * Mock do cliente do Supabase para os testes de formulários.
 * Segue o padrão de tests/features/portal/mockClient.ts: construtor
 * encadeável (insert/select/update/eq/in/order/single/maybeSingle...)
 * que registra as chamadas em `calls` e resolve com o configurado
 * em `results` por tabela.
 *
 * Este arquivo NÃO é um teste (não termina em .test.ts) e o Vitest não
 * o executa como tal.
 */

export type { CallRecord, TableResult };

export interface MockSupabase {
  client: { from: ReturnType<typeof vi.fn> };
  calls: CallRecord[];
  results: Map<string, TableResult>;
  mockFrom: ReturnType<typeof vi.fn>;
}

export function createMockSupabase(): MockSupabase {
  const calls: CallRecord[] = [];
  const results = new Map<string, TableResult>();
  const mockFrom = createMockFrom(calls, results);
  return { client: { from: mockFrom }, calls, results, mockFrom };
}

/** O mock pronto para `vi.mock('@/lib/supabase')` em cada teste. */
export const mockSupabase = createMockSupabase();

/** Busca as chamadas a um método de uma tabela (p. ex. insert em form_submissions). */
export function callsTo(
  mock: MockSupabase,
  table: string,
  method: string,
): CallRecord[] {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}
