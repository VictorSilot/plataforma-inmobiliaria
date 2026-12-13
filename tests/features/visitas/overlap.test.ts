import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISIT_DURATION_MINUTES,
  findOverlappingVisits,
  visitEndAt,
  type VisitSlot,
} from '@/features/visitas/services/overlap';

function slot(overrides: Partial<VisitSlot> & { scheduled_at: string }): VisitSlot {
  return {
    broker_id: 'broker-1',
    duration_minutes: 60,
    status: 'scheduled',
    ...overrides,
  };
}

describe('findOverlappingVisits (aviso de agenda, Etapa 5)', () => {
  it('detecta uma visita do mesmo corretor no mesmo horário', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' })];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual(existing);
  });

  it('não avisa se for outro corretor no mesmo horário', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', broker_id: 'broker-2' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('não avisa se uma visita terminar bem quando a outra começa', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T09:00:00.000Z' })];
    // A existente termina às 10:00; a candidata começa às 10:00.
    const candidate = slot({ scheduled_at: '2026-12-10T10:00:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('não avisa por visitas canceladas nem por "não compareceu"', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', status: 'cancelled' }),
      slot({ id: 'v-2', scheduled_at: '2026-12-10T10:00:00.000Z', status: 'no_show' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('respeita a duração prevista de cada visita', () => {
    // Existente de 30 minutos (10:00–10:30); candidata às 10:45: não se sobrepõe.
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', duration_minutes: 30 }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:45:00.000Z', duration_minutes: 30 });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);

    // A mesma existente se sobrepõe a uma candidata às 10:15.
    const earlier = slot({ scheduled_at: '2026-12-10T10:15:00.000Z', duration_minutes: 30 });
    expect(findOverlappingVisits(earlier, existing)).toHaveLength(1);
  });

  it('ao editar, exclui a própria visita', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' })];
    const candidate = slot({ id: 'v-1', scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('retorna todas as visitas em conflito, não só a primeira', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' }),
      slot({ id: 'v-2', scheduled_at: '2026-12-10T11:00:00.000Z' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z', duration_minutes: 120 });
    expect(findOverlappingVisits(candidate, existing)).toHaveLength(2);
  });
});

describe('visitEndAt', () => {
  it('soma a duração prevista ao horário de início', () => {
    expect(visitEndAt('2026-12-10T10:00:00.000Z', 90).toISOString()).toBe(
      '2026-12-10T11:30:00.000Z',
    );
  });

  it('usa 60 minutos quando a duração não é informada', () => {
    expect(DEFAULT_VISIT_DURATION_MINUTES).toBe(60);
    expect(visitEndAt('2026-12-10T10:00:00.000Z', null).toISOString()).toBe(
      '2026-12-10T11:00:00.000Z',
    );
  });
});
