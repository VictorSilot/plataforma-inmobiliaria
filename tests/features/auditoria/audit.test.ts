import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAuditEntries, listAuditActors } from '../../../src/features/auditoria/services/audit';
import { createMockFrom, type CallRecord, type TableResult } from '../mockSupabase';

const calls: CallRecord[] = [];
const results = new Map<string, TableResult>();
const mockFrom = createMockFrom(calls, results);

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: { from: () => ({ upload: vi.fn(), createSignedUrl: vi.fn(), remove: vi.fn() }) },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

/**
 * Visor de auditoría (Etapa 15): filtros y resolución del nombre del
 * actor desde profiles. La escritura en audit_log la hace el trigger
 * de la migración 015 (verificado en PGlite por scripts/rls-review.mjs),
 * no este servicio.
 */
describe('auditoria: visor', () => {
  const companyId = 'a1500000-0000-0000-0000-000000000001';

  beforeEach(() => {
    calls.length = 0;
    results.clear();
    results.set('audit_log', {
      default: {
        data: [
          {
            id: 'e1',
            company_id: companyId,
            actor_id: 'user-1',
            action: 'update',
            table_name: 'properties',
            record_id: 'prop-1',
            old_data: { status: 'capture' },
            new_data: { status: 'available' },
            created_at: '2026-12-08T10:05:00.000Z',
          },
        ],
        error: null,
      },
    });
    results.set('profiles', {
      default: { data: [{ id: 'user-1', full_name: 'Ana Administradora' }], error: null },
    });
  });

  it('lista las entradas con el nombre del actor resuelto', async () => {
    const entries = await listAuditEntries(companyId, {});
    expect(entries).toHaveLength(1);
    expect(entries[0].actor_name).toBe('Ana Administradora');
    expect(entries[0].action).toBe('update');
    expect(
      calls.some((c) => c.table === 'audit_log' && c.method === 'eq' && c.args[0] === 'company_id'),
    ).toBe(true);
  });

  it('aplica los filtros de usuario, tabla, acción y fecha', async () => {
    await listAuditEntries(companyId, {
      actorId: 'user-1',
      tableName: 'properties',
      action: 'update',
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.999Z',
    });
    const eqCalls = calls.filter((c) => c.table === 'audit_log' && c.method === 'eq');
    expect(eqCalls.map((c) => c.args[0])).toEqual(
      expect.arrayContaining(['company_id', 'actor_id', 'table_name', 'action']),
    );
    const gteCalls = calls.filter((c) => c.table === 'audit_log' && c.method === 'gte');
    expect(gteCalls).toHaveLength(1);
    const lteCalls = calls.filter((c) => c.table === 'audit_log' && c.method === 'lte');
    expect(lteCalls).toHaveLength(1);
  });

  it('lista los usuarios de la empresa para el filtro por usuario', async () => {
    const actors = await listAuditActors(companyId);
    expect(actors).toEqual([{ id: 'user-1', full_name: 'Ana Administradora' }]);
  });
});
