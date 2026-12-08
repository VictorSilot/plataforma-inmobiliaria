import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listBackups, verifyBackup } from '../../../src/features/auditoria/services/backups';
import type { Backup } from '../../../src/features/auditoria/types';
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
 * Panel de respaldos (Etapa 15). La verificación es HONESTA por
 * diseño: revisa solo los metadatos registrados y dice siempre que
 * NO se restauró ninguna copia.
 */
describe('auditoria: respaldos', () => {
  const companyId = 'a1500000-0000-0000-0000-000000000001';
  const doneBackup: Backup = {
    id: 'b1',
    company_id: companyId,
    type: 'full',
    status: 'done',
    storage_path: 'backups/demo/full.dump',
    size_bytes: 10485760,
    started_at: '2026-12-08T02:00:00.000Z',
    finished_at: '2026-12-08T02:04:37.000Z',
    error_message: null,
    created_at: '2026-12-08T02:04:37.000Z',
    updated_at: '2026-12-08T02:04:37.000Z',
  };

  beforeEach(() => {
    calls.length = 0;
    results.clear();
    results.set('backups', { default: { data: [doneBackup], error: null } });
  });

  it('lista los respaldos de la empresa, del más reciente al más antiguo', async () => {
    const backups = await listBackups(companyId);
    expect(backups).toHaveLength(1);
    expect(backups[0].status).toBe('done');
    expect(calls.some((c) => c.table === 'backups' && c.method === 'order')).toBe(true);
  });

  it('verifica los metadatos de un respaldo completado y advierte que no hubo restauración', () => {
    const result = verifyBackup(doneBackup);
    expect(result.verdict).toBe('metadatos_correctos');
    expect(result.checks.every((check) => check.passed)).toBe(true);
    expect(result.restoreDisclaimer).toContain('NO se restauró ninguna copia');
  });

  it('marca como incompleto un respaldo completado sin ruta ni tamaño', () => {
    const result = verifyBackup({ ...doneBackup, storage_path: null, size_bytes: null });
    expect(result.verdict).toBe('metadatos_incompletos');
    expect(result.checks.some((check) => !check.passed)).toBe(true);
    expect(result.restoreDisclaimer).toContain('NO se restauró ninguna copia');
  });

  it('informa de un respaldo fallido sin fingir que se verificó nada', () => {
    const result = verifyBackup({
      ...doneBackup,
      status: 'failed',
      finished_at: '2026-12-07T02:00:41.000Z',
      error_message: 'El almacenamiento no respondió.',
    });
    expect(result.verdict).toBe('respaldo_fallido');
    expect(result.checks[0].detail).toContain('FALLIDO');
    expect(result.restoreDisclaimer).toContain('NO se restauró ninguna copia');
  });

  it('no verifica un respaldo que todavía no terminó', () => {
    const result = verifyBackup({ ...doneBackup, status: 'running', finished_at: null });
    expect(result.verdict).toBe('respaldo_no_terminado');
  });
});
