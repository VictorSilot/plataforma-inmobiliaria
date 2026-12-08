import { vi } from 'vitest';
import {
  createMockFrom,
  type CallRecord,
  type TableResult,
} from '../mockSupabase';

/**
 * Mock del cliente de Supabase para los tests de formularios.
 * Sigue el patrón de tests/features/portal/mockClient.ts: constructor
 * encadenable (insert/select/update/eq/in/order/single/maybeSingle...)
 * que registra las llamadas en `calls` y resuelve con lo configurado
 * en `results` por tabla.
 *
 * Este archivo NO es una prueba (no termina en .test.ts) y Vitest no
 * lo ejecuta como tal.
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

/** El mock listo para `vi.mock('@/lib/supabase')` en cada test. */
export const mockSupabase = createMockSupabase();

/** Busca las llamadas a un método de una tabla (p. ej. insert en form_submissions). */
export function callsTo(
  mock: MockSupabase,
  table: string,
  method: string,
): CallRecord[] {
  return mock.calls.filter((c) => c.table === table && c.method === method);
}
