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

describe('findOverlappingVisits (advertencia de agenda, Etapa 5)', () => {
  it('detecta una visita del mismo corredor en el mismo horario', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' })];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual(existing);
  });

  it('no advierte si es otro corredor a la misma hora', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', broker_id: 'broker-2' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('no advierte si una visita termina justo cuando empieza la otra', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T09:00:00.000Z' })];
    // La existente termina a las 10:00; la candidata empieza a las 10:00.
    const candidate = slot({ scheduled_at: '2026-12-10T10:00:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('no advierte por visitas canceladas ni por "no asistió"', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', status: 'cancelled' }),
      slot({ id: 'v-2', scheduled_at: '2026-12-10T10:00:00.000Z', status: 'no_show' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('respeta la duración prevista de cada visita', () => {
    // Existente de 30 minutos (10:00–10:30); candidata a las 10:45: no se solapa.
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z', duration_minutes: 30 }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:45:00.000Z', duration_minutes: 30 });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);

    // La misma existente sí se solapa con una candidata a las 10:15.
    const earlier = slot({ scheduled_at: '2026-12-10T10:15:00.000Z', duration_minutes: 30 });
    expect(findOverlappingVisits(earlier, existing)).toHaveLength(1);
  });

  it('al editar, excluye la propia visita', () => {
    const existing = [slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' })];
    const candidate = slot({ id: 'v-1', scheduled_at: '2026-12-10T10:30:00.000Z' });
    expect(findOverlappingVisits(candidate, existing)).toEqual([]);
  });

  it('devuelve todas las visitas en conflicto, no solo la primera', () => {
    const existing = [
      slot({ id: 'v-1', scheduled_at: '2026-12-10T10:00:00.000Z' }),
      slot({ id: 'v-2', scheduled_at: '2026-12-10T11:00:00.000Z' }),
    ];
    const candidate = slot({ scheduled_at: '2026-12-10T10:30:00.000Z', duration_minutes: 120 });
    expect(findOverlappingVisits(candidate, existing)).toHaveLength(2);
  });
});

describe('visitEndAt', () => {
  it('suma la duración prevista a la hora de inicio', () => {
    expect(visitEndAt('2026-12-10T10:00:00.000Z', 90).toISOString()).toBe(
      '2026-12-10T11:30:00.000Z',
    );
  });

  it('usa 60 minutos cuando la duración no está informada', () => {
    expect(DEFAULT_VISIT_DURATION_MINUTES).toBe(60);
    expect(visitEndAt('2026-12-10T10:00:00.000Z', null).toISOString()).toBe(
      '2026-12-10T11:00:00.000Z',
    );
  });
});
