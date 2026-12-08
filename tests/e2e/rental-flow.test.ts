import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createContact, getContact } from '../../src/features/clientes/services/contacts';
import { createProperty, getProperty } from '../../src/features/inmuebles/services/properties';
import {
  createVisit,
  getVisit,
  listVisitsByProperty,
  recordVisitResult,
} from '../../src/features/visitas/services/visits';
import { activateContract, createContract } from '../../src/features/contratos/services/contracts';
import {
  createMonthlyCharge,
  createRental,
  getCharge,
  getRental,
  listChargesByRental,
  listPaymentsByRental,
} from '../../src/features/alquileres/services/rentals';
import { registerPayment } from '../../src/features/alquileres/services/payments';
import {
  createSettlementForRental,
  listSettlementsByRental,
} from '../../src/features/alquileres/services/settlements';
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
 * Flujo e2e 1 (Etapa 15): cliente → inmueble → visita → contrato →
 * alquiler → cargo → pago → liquidación.
 *
 * Cada paso afirma que los datos creados en el paso anterior son
 * visibles para el siguiente, usando los servicios REALES de las
 * etapas 3–7 sobre una base en memoria (tests/e2e/fakeSupabase.ts).
 * No hay RLS ni triggers aquí: la base real se verifica con
 * scripts/verify-migrations.mjs y scripts/rls-review.mjs.
 */
describe('e2e: alquiler completo (cliente → liquidación)', () => {
  const companyId = 'e2e00000-0000-0000-0000-000000000001';
  const userId = 'e2e00000-0000-0000-0000-000000000002';
  const brokerId = 'e2e00000-0000-0000-0000-000000000003';
  let store: Store;

  beforeEach(() => {
    store = new Map();
    mockFrom.mockImplementation((table: string) => new FakeQueryBuilder(store, table));
  });

  it('recorre el flujo completo con los valores verificados a mano', async () => {
    // 1. Cliente propietario y cliente inquilino.
    const owner = await createContact(companyId, {
      type: 'person',
      fullName: 'María Propietaria E2E',
      email: 'maria.e2e@ejemplo.invalid',
      phone: '+55 67 99999-0001',
      roles: ['owner'],
    });
    const tenant = await createContact(companyId, {
      type: 'person',
      fullName: 'João Inquilino E2E',
      email: 'joao.e2e@ejemplo.invalid',
      phone: '+55 67 99999-0002',
      roles: ['tenant'],
    });
    expect(owner.id).toBeTruthy();
    expect(tenant.id).toBeTruthy();

    // El propietario creado es visible al crear el inmueble.
    const ownerAgain = await getContact(companyId, owner.id);
    expect(ownerAgain?.full_name).toBe('María Propietaria E2E');
    expect(ownerAgain?.roles).toContain('owner');

    // 2. Inmueble del propietario.
    const property = await createProperty(companyId, {
      title: 'Casa E2E en el Centro',
      type: 'house',
      purpose: 'rent',
      status: 'available',
      owner_id: owner.id,
      address_neighborhood: 'Centro',
      rent_price: 2000,
    });
    const propertyAgain = await getProperty(companyId, property.id);
    expect(propertyAgain?.owner_id).toBe(owner.id);
    expect(propertyAgain?.rent_price).toBe(2000);

    // 3. Visita del inquilino al inmueble, con resultado.
    const visit = await createVisit(
      companyId,
      {
        property_id: property.id,
        client_id: tenant.id,
        broker_id: brokerId,
        date: '2026-03-02',
        time: '10:00',
        duration_minutes: 60,
        status: 'scheduled',
        scheduled_at: '2026-03-02T10:00:00.000Z',
      },
      userId,
    );
    const visitsOfProperty = await listVisitsByProperty(companyId, property.id);
    expect(visitsOfProperty.map((v) => v.id)).toContain(visit.id);

    await recordVisitResult(visit.id, {
      outcome: 'interested',
      interest_level: 'high',
      proposal_value: null,
      feedback: 'Le gustó la casa.',
      next_action: 'Preparar contrato.',
      next_action_at: null,
    });
    const visitDone = await getVisit(companyId, visit.id);
    expect(visitDone?.status).toBe('done');
    expect(visitDone?.outcome).toBe('interested');
    expect(visitDone?.client_id).toBe(tenant.id);

    // 4. Contrato de alquiler entre propietario e inquilino, activado.
    const contract = await createContract(
      companyId,
      {
        propertyId: property.id,
        ownerId: owner.id,
        clientId: tenant.id,
        brokerId,
        title: 'Contrato de alquiler E2E',
        data: { monthly_value: 2000 },
      },
      userId,
    );
    expect(contract.status).toBe('draft');
    const activeContract = await activateContract(companyId, contract.id, userId, {
      confirmed: true,
    });
    expect(activeContract.status).toBe('active');

    // 5. Alquiler vigente sobre ese contrato e inmueble.
    const rental = await createRental(companyId, {
      property_id: property.id,
      owner_id: owner.id,
      tenant_id: tenant.id,
      broker_id: brokerId,
      start_date: '2026-03-01',
      end_date: '2027-02-28',
      monthly_value: 2000,
      due_day: 10,
      guarantee_type: 'deposit',
      admin_commission_percent: 10,
      fine_percent: 2,
      interest_percent_monthly: 1,
      status: 'active',
    });
    const rentalAgain = await getRental(companyId, rental.id);
    expect(rentalAgain?.property_id).toBe(property.id);
    expect(rentalAgain?.tenant_id).toBe(tenant.id);
    expect(rentalAgain?.monthly_value).toBe(2000);

    // 6. Cargo mensual de marzo y pago completo del inquilino.
    const charge = await createMonthlyCharge(companyId, rental, {
      reference_month: '2026-03',
      due_date: '2026-03-10',
      expected_value: 2000,
    });
    const charges = await listChargesByRental(companyId, rental.id);
    expect(charges.map((c) => c.id)).toContain(charge.id);

    const { payment, receipt } = await registerPayment(
      companyId,
      charge,
      rental,
      {
        rent_charge_id: charge.id,
        value: 2000,
        paid_at: '2026-03-10',
        payment_method: 'pix',
        duplicate_confirmed: false,
      },
      userId,
    );
    expect(payment.rent_charge_id).toBe(charge.id);
    expect(payment.value).toBe(2000);
    expect(receipt.rent_payment_id).toBe(payment.id);

    const chargeAfterPayment = await getCharge(companyId, charge.id);
    expect(chargeAfterPayment?.status).toBe('paid');
    const payments = await listPaymentsByRental(companyId, rental.id);
    expect(payments.map((p) => p.id)).toContain(payment.id);

    // 7. Liquidación al propietario: 2000 − comisión 10 % (200) −
    // gastos 50 = neto 1750 (misma matemática verificada en la Etapa 7).
    const settlement = await createSettlementForRental(companyId, rental, {
      reference_month: '2026-03',
      tenantPaidValue: 2000,
      expensesValue: 50,
    });
    expect(settlement.tenant_paid_value).toBe(2000);
    expect(settlement.commission_value).toBe(200);
    expect(settlement.expenses_value).toBe(50);
    expect(settlement.net_value).toBe(1750);
    const settlements = await listSettlementsByRental(companyId, rental.id);
    expect(settlements.map((s) => s.id)).toContain(settlement.id);
    expect(settlements[0].rental_contract_id).toBe(rental.id);
  });
});
