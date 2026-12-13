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
 * Painel de backups (Etapa 15). A verificação é HONESTA por
 * design: revisa apenas os metadados registrados e diz sempre que
 * NENHUMA cópia foi restaurada.
 */
describe('auditoria: backups', () => {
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

  it('lista os backups da empresa, do mais recente ao mais antigo', async () => {
    const backups = await listBackups(companyId);
    expect(backups).toHaveLength(1);
    expect(backups[0].status).toBe('done');
    expect(calls.some((c) => c.table === 'backups' && c.method === 'order')).toBe(true);
  });

  it('verifica os metadados de um backup concluído e adverte que não houve restauração', () => {
    const result = verifyBackup(doneBackup);
    expect(result.verdict).toBe('metadatos_correctos');
    expect(result.checks.every((check) => check.passed)).toBe(true);
    expect(result.restoreDisclaimer).toContain('NENHUMA cópia foi restaurada');
  });

  it('marca como incompleto um backup concluído sem caminho nem tamanho', () => {
    const result = verifyBackup({ ...doneBackup, storage_path: null, size_bytes: null });
    expect(result.verdict).toBe('metadatos_incompletos');
    expect(result.checks.some((check) => !check.passed)).toBe(true);
    expect(result.restoreDisclaimer).toContain('NENHUMA cópia foi restaurada');
  });

  it('informa de um backup que falhou sem fingir que nada foi verificado', () => {
    const result = verifyBackup({
      ...doneBackup,
      status: 'failed',
      finished_at: '2026-12-07T02:00:41.000Z',
      error_message: 'O armazenamento não respondeu.',
    });
    expect(result.verdict).toBe('respaldo_fallido');
    expect(result.checks[0].detail).toContain('FALHOU');
    expect(result.restoreDisclaimer).toContain('NENHUMA cópia foi restaurada');
  });

  it('não verifica um backup que ainda não terminou', () => {
    const result = verifyBackup({ ...doneBackup, status: 'running', finished_at: null });
    expect(result.verdict).toBe('respaldo_no_terminado');
  });
});
