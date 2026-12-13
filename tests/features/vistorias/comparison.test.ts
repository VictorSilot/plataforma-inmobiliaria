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
    room: 'Cozinha',
    element: 'Torneira',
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

  it('marca sem alteração quando o estado é igual em entrada e saída', () => {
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

  it('marca diferença quando o estado muda e exige nota humana', () => {
    const summary = compareInspections(
      [item({ id: 'e1', element: 'Paredes', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          element: 'Paredes',
          condition: 'damaged',
          description: 'Marca nova junto à bancada.',
        }),
      ],
    );
    expect(summary.changed).toBe(1);
    expect(summary.rows[0].status).toBe('changed');
    expect(summary.rows[0].entryCondition).toBe('good');
    expect(summary.rows[0].exitCondition).toBe('damaged');
    // Sem nota humana, a diferença fica pendente de revisão.
    expect(summary.hasUnreviewedDifferences).toBe(true);
  });

  it('não conclui nada sozinha: uma diferença com nota humana já não está pendente', () => {
    const summary = compareInspections(
      [item({ id: 'e1', element: 'Torneira', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          element: 'Torneira',
          condition: 'regular',
          comparison_note: 'Desgaste normal.',
        }),
      ],
    );
    expect(summary.changed).toBe(1);
    expect(summary.rows[0].comparisonNote).toBe('Desgaste normal.');
    expect(summary.hasUnreviewedDifferences).toBe(false);
  });

  it('um dano preexistente que continua igual é "sem alteração", não uma diferença nova', () => {
    const summary = compareInspections(
      [
        item({
          id: 'e1',
          room: 'Banheiro',
          element: 'Paredes',
          condition: 'regular',
          description: 'Mancha preexistente junto ao chuveiro.',
        }),
      ],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          room: 'Banheiro',
          element: 'Paredes',
          condition: 'regular',
          description: 'A mancha preexistente continua igual.',
        }),
      ],
    );
    expect(summary.same).toBe(1);
    expect(summary.changed).toBe(0);
  });

  it('marca só na entrada e só na saída', () => {
    const summary = compareInspections(
      [
        item({ id: 'e1', element: 'Piso', condition: 'good' }),
        item({ id: 'e2', room: 'Banheiro', element: 'Vaso sanitário', condition: 'good' }),
      ],
      [
        item({ id: 's1', inspection_id: 'insp-exit', element: 'Piso', condition: 'good' }),
        item({
          id: 's2',
          inspection_id: 'insp-exit',
          room: 'Área de serviço',
          element: 'Varal',
          condition: 'good',
        }),
      ],
    );
    expect(summary.total).toBe(3);
    expect(summary.onlyEntry).toBe(1);
    expect(summary.onlyExit).toBe(1);
    expect(summary.rows.find((r) => r.element === 'Vaso sanitário')?.status).toBe('only_entry');
    expect(summary.rows.find((r) => r.element === 'Varal')?.status).toBe('only_exit');
    expect(summary.hasUnreviewedDifferences).toBe(true);
  });

  it('pareia por ambiente e elemento sem distinguir maiúsculas nem espaços', () => {
    const summary = compareInspections(
      [item({ id: 'e1', room: 'Cozinha', element: 'Torneira', condition: 'good' })],
      [
        item({
          id: 's1',
          inspection_id: 'insp-exit',
          room: '  cozinha ',
          element: 'TORNEIRA',
          condition: 'regular',
        }),
      ],
    );
    expect(summary.total).toBe(1);
    expect(summary.changed).toBe(1);
  });

  it('com duas vistorias vazias não há nada que comparar', () => {
    const summary = compareInspections([], []);
    expect(summary.total).toBe(0);
    expect(summary.hasUnreviewedDifferences).toBe(false);
  });
});
