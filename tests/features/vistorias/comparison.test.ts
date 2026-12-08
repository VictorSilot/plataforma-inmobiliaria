import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeMockSupabase } from './mockClient';
import {
  compareInspections,
} from '../../../src/features/vistorias/services/comparison';
import type { InspectionItem } from '../../../src/features/vistorias/types';

const mock = makeMockSupabase();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: mock.from,
    storage: { from: mock.storageFrom },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

function item(overrides: Partial<InspectionItem> & { id: string }): InspectionItem {
  return {
    company_id: 'comp-1',
    inspection_id: 'insp-entry',
    room: 'Cocina',
    element: 'Grifo',
    condition: 'good',
    description: null,
    photo_storage_paths: [],
    comparison_note: null,
    created_at: '2025-12-01T10:00:00Z',
    updated_at: '2025-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('compareInspections', () => {
  beforeEach(() => {
    mock.calls.length = 0;
    mock.results.clear();
  });

  it('marca sin cambio cuando el estado es igual en entrada y salida', () => {
    const summary = compareInspections(
      [item({ id: 'e1', element: 'Piso', condition: 'good' })],
      [item({ id: 's1', inspection_id: 'insp-exit', element: 'Piso', condition: 'good' })],
    );
    expect(summary.total).toBe(1);
    expect(summary.same).toBe(1);
    expect(summary.changed).toBe(0);
    expect(summary.rows[0].status).toBe('same');
    expect(summary.hasUnreviewedDifferences).toBe(false);
  });

  it('marca diferencia cuando el estado cambia y exige nota humana', () => {
    const summary = compareInspections(
      [item({ id: 'e1', element: 'Paredes', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          element: 'Paredes',
          condition: 'damaged',
          description: 'Marca nueva junto a la mesada.',
        }),
      ],
    );
    expect(summary.changed).toBe(1);
    expect(summary.rows[0].status).toBe('changed');
    expect(summary.rows[0].entryCondition).toBe('good');
    expect(summary.rows[0].exitCondition).toBe('damaged');
    // Sin nota humana, la diferencia queda pendiente de revisión.
    expect(summary.hasUnreviewedDifferences).toBe(true);
  });

  it('no concluye nada solo: una diferencia con nota humana ya no está pendiente', () => {
    const summary = compareInspections(
      [item({ id: 'e1', element: 'Grifo', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          element: 'Grifo',
          condition: 'regular',
          comparison_note: 'Desgaste normal.',
        }),
      ],
    );
    expect(summary.changed).toBe(1);
    expect(summary.rows[0].comparisonNote).toBe('Desgaste normal.');
    expect(summary.hasUnreviewedDifferences).toBe(false);
  });

  it('un daño preexistente que sigue igual es "sin cambio", no una diferencia nueva', () => {
    const summary = compareInspections(
      [
        item({
          id: 'e1',
          room: 'Baño',
          element: 'Paredes',
          condition: 'regular',
          description: 'Mancha preexistente junto a la ducha.',
        }),
      ],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          room: 'Baño',
          element: 'Paredes',
          condition: 'regular',
          description: 'La mancha preexistente sigue igual.',
        }),
      ],
    );
    expect(summary.same).toBe(1);
    expect(summary.changed).toBe(0);
  });

  it('marca solo en la entrada y solo en la salida', () => {
    const summary = compareInspections(
      [
        item({ id: 'e1', element: 'Piso', condition: 'good' }),
        item({ id: 'e2', room: 'Baño', element: 'Inodoro', condition: 'good' }),
      ],
      [
        item({ id: 's1', inspection_id: 'insp-exit', element: 'Piso', condition: 'good' }),
        item({
          id: 's2',
          inspection_id: 'insp-exit',
          room: 'Área de servicio',
          element: 'Tendedero',
          condition: 'good',
        }),
      ],
    );
    expect(summary.total).toBe(3);
    expect(summary.onlyEntry).toBe(1);
    expect(summary.onlyExit).toBe(1);
    expect(summary.rows.find((r) => r.element === 'Inodoro')?.status).toBe('only_entry');
    expect(summary.rows.find((r) => r.element === 'Tendedero')?.status).toBe('only_exit');
    expect(summary.hasUnreviewedDifferences).toBe(true);
  });

  it('empareja por ambiente y elemento sin distinguir mayúsculas ni espacios', () => {
    const summary = compareInspections(
      [item({ id: 'e1', room: 'Cocina', element: 'Grifo', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          room: '  cocina ',
          element: 'GRIFO',
          condition: 'regular',
        }),
      ],
    );
    expect(summary.total).toBe(1);
    expect(summary.changed).toBe(1);
  });

  it('con dos vistorias vacías no hay nada que comparar', () => {
    const summary = compareInspections([], []);
    expect(summary.total).toBe(0);
    expect(summary.hasUnreviewedDifferences).toBe(false);
  });
});
