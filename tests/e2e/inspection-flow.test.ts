import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContact } from '..//../src/features/clientes/services/contacts';
import { createProperty } from '..//../src/features/inmuebles/services/properties';
import { createRental } from '..//../src/features/alquileres/services/rentals';
import {
  createInspection,
  findCounterpartInspection,
  getInspectionWithItems,
  listInspectionItems,
  listInspectionsByRental,
  saveInspectionItems,
} from '..//../src/features/vistorias/services/inspections';
import { compareInspections } from '..//../src/features/vistorias/services/comparison';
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
 * Flujo e2e 3 (Etapa 15): vistoria de entrada → vistoria de salida
 * con comparación.
 *
 * La comparación es solo de estados por ambiente/elemento: nunca se
 * valora un daño en dinero (regla de la Etapa 8). La nota de
 * comparación solo la escribe una persona.
 */
describe('e2e: vistoria de entrada → salida con comparación', () => {
  const companyId = 'e2e00000-0000-0000-0000-000000000021';
  let store: Store;

  beforeEach(() => {
    store = new Map();
    mockFrom.mockImplementation((table: string) => new FakeQueryBuilder(store, table));
  });

  it('compara entrada y salida del mismo alquiler ítem por ítem', async () => {
    const owner = await createContact(companyId, {
      type: 'person',
      fullName: 'María Propietaria E2E',
      email: 'maria.e2e@ejemplo.invalid',
      roles: ['owner'],
    });
    const tenant = await createContact(companyId, {
      type: 'person',
      fullName: 'João Inquilino E2E',
      email: 'joao.e2e@ejemplo.invalid',
      roles: ['tenant'],
    });
    const property = await createProperty(companyId, {
      title: 'Casa E2E para vistoria',
      type: 'house',
      purpose: 'rent',
      status: 'available',
      owner_id: owner.id,
      address_neighborhood: 'Centro',
      rent_price: 2000,
    });
    const rental = await createRental(companyId, {
      property_id: property.id,
      owner_id: owner.id,
      tenant_id: tenant.id,
      start_date: '2026-03-01',
      end_date: '2027-02-28',
      monthly_value: 2000,
      due_day: 10,
      guarantee_type: 'deposit',
      status: 'active',
    });

    // Vistoria de entrada con 3 ítems.
    const entry = await createInspection(companyId, {
      property_id: property.id,
      rental_contract_id: rental.id,
      type: 'entry',
      inspection_date: '2026-03-01T10:00',
      status: 'done',
      items: [],
    });
    const entryItems = await saveInspectionItems(
      companyId,
      entry.id,
      [
        { room: 'Cocina', element: 'Piso', condition: 'good' },
        { room: 'Baño', element: 'Grifo', condition: 'excellent' },
        { room: 'Sala', element: 'Paredes', condition: 'good' },
      ],
      new Map(),
    );
    expect(entryItems).toHaveLength(3);

    const entryAgain = await getInspectionWithItems(companyId, entry.id);
    expect(entryAgain?.items).toHaveLength(3);
    expect(entryAgain?.rental_contract_id).toBe(rental.id);

    // Vistoria de salida del MISMO alquiler: un ítem empeoró, uno
    // sigue igual, uno desapareció y aparece uno nuevo.
    const exit = await createInspection(companyId, {
      property_id: property.id,
      rental_contract_id: rental.id,
      type: 'exit',
      inspection_date: '2027-02-28T10:00',
      status: 'done',
      items: [],
    });
    const exitItems = await saveInspectionItems(
      companyId,
      exit.id,
      [
        {
          room: 'Cocina',
          element: 'Piso',
          condition: 'damaged',
          description: 'Raya profunda en el piso.',
        },
        { room: 'Baño', element: 'Grifo', condition: 'excellent' },
        { room: 'Dormitorio', element: 'Ventana', condition: 'good' },
      ],
      new Map(),
    );
    expect(exitItems).toHaveLength(3);

    // Ambas vistorias están visibles en el alquiler.
    const inspections = await listInspectionsByRental(companyId, rental.id);
    expect(inspections.map((i) => i.id)).toEqual(expect.arrayContaining([entry.id, exit.id]));

    // La contraparte de la salida es la entrada (y viceversa).
    const counterpartOfExit = await findCounterpartInspection(companyId, exit);
    expect(counterpartOfExit?.id).toBe(entry.id);
    const counterpartOfEntry = await findCounterpartInspection(companyId, entry);
    expect(counterpartOfEntry?.id).toBe(exit.id);

    // Comparación ítem por ítem.
    const savedEntryItems = await listInspectionItems(companyId, entry.id);
    const savedExitItems = await listInspectionItems(companyId, exit.id);
    const summary = compareInspections(savedEntryItems, savedExitItems);
    expect(summary.total).toBe(4);
    expect(summary.changed).toBe(1);
    expect(summary.same).toBe(1);
    expect(summary.onlyEntry).toBe(1);
    expect(summary.onlyExit).toBe(1);
    expect(summary.hasUnreviewedDifferences).toBe(true);

    const changedRow = summary.rows.find((row) => row.room === 'Cocina' && row.element === 'Piso');
    expect(changedRow?.entryCondition).toBe('good');
    expect(changedRow?.exitCondition).toBe('damaged');
    expect(changedRow?.status).toBe('changed');
    const sameRow = summary.rows.find((row) => row.room === 'Baño' && row.element === 'Grifo');
    expect(sameRow?.entryCondition).toBe('excellent');
    expect(sameRow?.exitCondition).toBe('excellent');
    expect(sameRow?.status).toBe('same');
  });
});
