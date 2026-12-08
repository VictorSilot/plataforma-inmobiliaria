import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContact } from '..//../src/features/clientes/services/contacts';
import { createProperty } from '..//../src/features/inmuebles/services/properties';
import {
  approveValuation,
  getValuation,
  getValuationCalculation,
  saveCalculation,
} from '..//../src/features/evaluaciones/services/valuations';
import { createValuation } from '..//../src/features/evaluaciones/services/valuations';
import {
  createComparable,
  linkComparableToValuation,
  listComparablesByValuation,
} from '..//../src/features/evaluaciones/services/comparables';
import { loadPtamData } from '..//../src/features/evaluaciones/services/ptam';
import { FakeQueryBuilder, type Store } from './fakeSupabase';

const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  requireSupabase: () => ({
    from: (table: string) => mockFrom(table),
    storage: {
      from: () => ({
        upload: vi.fn(async () => ({ data: { path: 'pendiente/archivo' }, error: null })),
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl: 'https://ejemplo.invalid/foto' },
          error: null,
        })),
        remove: vi.fn(async () => ({ data: null, error: null })),
      }),
    },
  }),
  isSupabaseConfigured: true,
  supabase: null,
}));

/**
 * Flujo e2e 2 (Etapa 15): evaluación → PTAM.
 *
 * Misma matemática verificada a mano en la Etapa 10:
 * C1 430.000 + 10.000 = 440.000; C2 470.000 − 15.000 = 455.000;
 * C3 460.000 + 5.000 = 465.000; promedio 1.360.000 ÷ 3 = R$ 453.333,33.
 * El PTAM queda en BORRADOR hasta la aprobación explícita del perito.
 */
describe('e2e: evaluación → PTAM', () => {
  const companyId = 'e2e00000-0000-0000-0000-000000000011';
  const appraiserId = 'e2e00000-0000-0000-0000-000000000012';
  let store: Store;

  beforeEach(() => {
    store = new Map();
    mockFrom.mockImplementation((table: string) => new FakeQueryBuilder(store, table));
  });

  it('calcula el valor con comparables y genera el PTAM con aprobación humana', async () => {
    const requester = await createContact(companyId, {
      type: 'person',
      fullName: 'Carlos Solicitante E2E',
      email: 'carlos.e2e@ejemplo.invalid',
      roles: ['owner'],
    });
    const property = await createProperty(companyId, {
      title: 'Apartamento E2E para tasar',
      type: 'apartment',
      purpose: 'sale',
      status: 'available',
      owner_id: requester.id,
      address_neighborhood: 'Centro',
      sale_price: 450000,
    });

    // Evaluación vinculada al inmueble y al solicitante creados antes.
    const valuation = await createValuation(companyId, {
      property_id: property.id,
      requester_id: requester.id,
      appraiser_id: appraiserId,
      purpose: 'sale',
      method: 'comparative',
    });
    expect(valuation.status).toBe('requested');
    expect(valuation.property_id).toBe(property.id);

    // Tres comparables con fuente obligatoria, vinculados a la evaluación.
    const comparableValues = [430000, 470000, 460000];
    const comparables = [];
    for (const value of comparableValues) {
      const comparable = await createComparable(companyId, {
        source: 'portal',
        address_neighborhood: 'Centro',
        address_city: 'Campo Grande',
        type: 'apartment',
        value,
        reference_date: '2026-03-01',
      });
      await linkComparableToValuation(comparable.id, valuation.id);
      comparables.push(comparable);
    }
    const linked = await listComparablesByValuation(companyId, valuation.id);
    expect(linked).toHaveLength(3);
    expect(linked.every((c) => c.source === 'portal')).toBe(true);

    // Cálculo transparente con ajustes motivados.
    const { estimate } = await saveCalculation(companyId, valuation, linked, [
      {
        comparableId: comparables[0].id,
        adjustmentAmount: 10000,
        adjustmentReason: 'Estado de conservación superior.',
      },
      {
        comparableId: comparables[1].id,
        adjustmentAmount: -15000,
        adjustmentReason: 'Sin reforma reciente.',
      },
      {
        comparableId: comparables[2].id,
        adjustmentAmount: 5000,
        adjustmentReason: 'Mejor ubicación dentro del barrio.',
      },
    ]);
    expect(estimate).toBeCloseTo(453333.33, 2);

    const concluded = await getValuation(companyId, valuation.id);
    expect(concluded?.conclusion_value).toBeCloseTo(453333.33, 2);
    expect(concluded?.status).toBe('done');
    // En la base real approved_at es NULL; en la base en memoria la
    // columna simplemente no existe hasta aprobar (falsy en ambos casos).
    expect(concluded?.approved_at).toBeFalsy();

    // La memoria de cálculo quedó guardada y es visible para el PTAM.
    const { items } = await getValuationCalculation(companyId, valuation.id);
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.adjusted_value).sort()).toEqual([440000, 455000, 465000]);

    // PTAM: borrador hasta aprobación, con el promedio y las filas.
    const ptamBefore = await loadPtamData(companyId, valuation.id);
    expect(ptamBefore).not.toBeNull();
    expect(ptamBefore?.status).toBe('draft');
    expect(ptamBefore?.isApproved).toBe(false);
    expect(ptamBefore?.averageAdjusted).toBeCloseTo(453333.33, 2);
    expect(ptamBefore?.rows).toHaveLength(3);
    expect(ptamBefore?.conclusionFormatted).toContain('453.333,33');

    // Aprobación explícita por un profesional responsable.
    await approveValuation(concluded as NonNullable<typeof concluded>, appraiserId);
    const approved = await getValuation(companyId, valuation.id);
    expect(approved?.approved_by).toBe(appraiserId);
    expect(approved?.approved_at).not.toBeNull();

    const ptamAfter = await loadPtamData(companyId, valuation.id);
    expect(ptamAfter?.isApproved).toBe(true);
  });
});
