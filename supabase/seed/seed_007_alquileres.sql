-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 7
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002, 005 y 007
-- y los seeds anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_003_crm.sql (propietaria e inquilino).
--   3. Aplicar supabase/seed/seed_005_corredores_visitas.sql (corredor).
--   4. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), la propietaria
-- 44444444-4444-4444-4444-444444444444 ("María Propietaria de Prueba"),
-- el inquilino 66666666-6666-6666-6666-666666666666 ("João Inquilino de
-- Prueba") y el corredor 66666666-6666-6666-6666-666666666666 de la tabla
-- brokers ("Carlos Corretor", CRECI 012345/MS). Crea un inmueble propio
-- de prueba (serie 9999...) y:
--   * 1 regla de comisión de EJEMPLO DE PRUEBA (administración, 10 %)
--   * 1 contrato de alquiler de prueba (alquiler R$ 2.000,00/mes,
--     vencimiento día 10, comisión de administración 10 %, multa 2 %,
--     interés 1 % mensual, garantía: depósito)
--   * 4 cargos mensuales (2025-12 a 2026-03) en estados distintos
--   * 3 pagos (uno con mora, uno a tiempo, uno parcial) y 2 recibos
--   * 1 liquidación al propietario (2026-01) y 1 comisión del corredor
--
-- TODOS LOS VALORES SON REDONDOS para verificar la matemática a mano:
--
-- Cargo 2025-12 (pagado con 10 días de atraso):
--   alquiler esperado      R$ 2.000,00
--   multa 2 %              R$    40,00  (2.000,00 × 0,02)
--   interés 1 %/mes × 10/30 días
--                          R$     6,67  (2.000,00 × 0,01 × 10/30 = 6,6667 → 6,67)
--   total a pagar          R$ 2.046,67
--   pagado el 2025-12-20   R$ 2.046,67 → saldo pendiente R$ 0,00
--
-- Cargo 2026-01 (pagado a tiempo):
--   alquiler esperado      R$ 2.000,00
--   multa / interés        R$     0,00  (pago el 2026-01-09, antes del vencimiento)
--   pagado                 R$ 2.000,00 → saldo pendiente R$ 0,00
--
-- Cargo 2026-02 (pago parcial):
--   alquiler esperado      R$ 2.000,00
--   pagado el 2026-02-10   R$ 1.000,00 → saldo pendiente R$ 1.000,00
--
-- Cargo 2026-03 (sin pagar):
--   alquiler esperado      R$ 2.000,00
--   pagado                 R$     0,00 → saldo pendiente R$ 2.000,00
--
-- Liquidación 2026-01 (propietaria María):
--   pagado por el inquilino R$ 2.000,00
--   comisión 10 %           R$   200,00  (2.000,00 × 0,10)
--   gastos autorizados      R$    50,00
--   neto a transferir       R$ 1.750,00  (2.000,00 − 200,00 − 50,00)
--
-- Comisión del corredor (Carlos Corretor, regla administración 10 %):
--   base R$ 2.000,00 × 10 % = R$ 200,00
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING).
-- Los pagos y recibos dependen del contrato y de los cargos; si el
-- contrato no existe (porque no se aplicaron los seeds previos), las
-- inserciones dependientes simplemente no crean filas.
-- ============================================================================

-- Empresa de demostración (debe existir; la crea supabase/seed/seed.sql).
INSERT INTO public.companies (
  id, legal_name, trade_name, email, phone,
  address_city, address_state, status
) VALUES (
  '11111111-1111-1111-1111-111111111111',
  'Inmobiliaria Demo LTDA (DATOS DE PRUEBA)',
  'Inmobiliaria Demo (DATOS DE PRUEBA)',
  'demo@inmobiliaria-demo.invalid',
  '+55 67 99999-0000',
  'Campo Grande', 'MS', 'active'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Inmueble de prueba para el alquiler (serie 9999...)
-- ----------------------------------------------------------------------------
INSERT INTO public.properties (
  id, company_id, code, title, type, purpose, status, condition,
  owner_id, address_street, address_number, address_neighborhood,
  address_city, address_state, bedrooms, bathrooms, garages, rent_price
) VALUES (
  '99999999-9999-9999-9999-999999999991',
  '11111111-1111-1111-1111-111111111111',
  'CAS-9007', 'Casa de prueba en alquiler (DATOS DE PRUEBA)',
  'house', 'rent', 'rented', 'good',
  '44444444-4444-4444-4444-444444444444',
  'Rua das Flores', '700', 'Jardim dos Estados',
  'Campo Grande', 'MS', 3, 2, 2, 2000.00
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Regla de comisión — *** EJEMPLO DE PRUEBA ***
-- Es el ÚNICO ejemplo del seed. No es un valor por defecto del sistema:
-- cada empresa debe definir sus propias reglas en
-- /alquileres/reglas-comision (la interfaz exige el porcentaje).
-- ----------------------------------------------------------------------------
INSERT INTO public.commission_rules (
  id, company_id, name, type, percent, min_value, max_value, is_active
) VALUES (
  '99999999-9999-9999-9999-999999999951',
  '11111111-1111-1111-1111-111111111111',
  'Administración de alquiler — EJEMPLO DE PRUEBA',
  'administration', 10.00, NULL, NULL, true
)
ON CONFLICT (company_id, name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Contrato de alquiler de prueba
-- Alquiler R$ 2.000,00/mes, vencimiento día 10, vigencia 2025-12-01 a
-- 2026-11-30, comisión de administración 10 %, multa 2 %, interés
-- moratorio 1 % mensual, garantía: depósito de R$ 2.000,00.
-- El corredor solo se vincula si existe el broker de seed_005.
-- ----------------------------------------------------------------------------
INSERT INTO public.rental_contracts (
  id, company_id, property_id, owner_id, tenant_id, broker_id,
  start_date, end_date, monthly_value, due_day,
  guarantee_type, guarantee_details,
  admin_commission_percent, adjustment_index, adjustment_period_months,
  fine_percent, interest_percent_monthly, status
)
SELECT
  '99999999-9999-9999-9999-999999999901',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999991',
  '44444444-4444-4444-4444-444444444444',
  '66666666-6666-6666-6666-666666666666',
  b.id,
  '2025-12-01', '2026-11-30', 2000.00, 10,
  'deposit', 'Depósito de garantía de R$ 2.000,00 (DATOS DE PRUEBA).',
  10.00, 'IPCA', 12,
  2.00, 1.00, 'active'
FROM (SELECT '66666666-6666-6666-6666-666666666666'::uuid AS broker_id) wanted
LEFT JOIN public.brokers b ON b.id = wanted.broker_id
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Cargos mensuales 2025-12 a 2026-03 (ver la matemática en el encabezado)
-- ----------------------------------------------------------------------------
INSERT INTO public.rent_charges (
  id, company_id, rental_contract_id, reference_month, due_date,
  expected_value, paid_value, fine_value, interest_value,
  correction_value, discount_value, status, days_late
) VALUES
  (
    '99999999-9999-9999-9999-999999999911',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999901',
    '2025-12', '2025-12-10',
    2000.00, 2046.67, 40.00, 6.67,
    0.00, 0.00, 'paid', 10
  ),
  (
    '99999999-9999-9999-9999-999999999912',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999901',
    '2026-01', '2026-01-10',
    2000.00, 2000.00, 0.00, 0.00,
    0.00, 0.00, 'paid', 0
  ),
  (
    '99999999-9999-9999-9999-999999999913',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999901',
    '2026-02', '2026-02-10',
    2000.00, 1000.00, 0.00, 0.00,
    0.00, 0.00, 'partially_paid', 0
  ),
  (
    '99999999-9999-9999-9999-999999999914',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999901',
    '2026-03', '2026-03-10',
    2000.00, 0.00, 0.00, 0.00,
    0.00, 0.00, 'overdue', 0
  )
ON CONFLICT (rental_contract_id, reference_month) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Pagos de prueba (registro manual; la plataforma NUNCA simula pagos)
-- ----------------------------------------------------------------------------
INSERT INTO public.rent_payments (
  id, company_id, rent_charge_id, rental_contract_id,
  paid_at, value, payment_method, reference
) VALUES
  (
    '99999999-9999-9999-9999-999999999921',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999911',
    '99999999-9999-9999-9999-999999999901',
    '2025-12-20T10:00:00-04:00', 2046.67, 'pix',
    'Pago con mora: alquiler 2.000,00 + multa 40,00 + interés 6,67 (DATOS DE PRUEBA).'
  ),
  (
    '99999999-9999-9999-9999-999999999922',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999912',
    '99999999-9999-9999-9999-999999999901',
    '2026-01-09T10:00:00-04:00', 2000.00, 'pix',
    'Pago a tiempo del alquiler de enero (DATOS DE PRUEBA).'
  ),
  (
    '99999999-9999-9999-9999-999999999923',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999913',
    '99999999-9999-9999-9999-999999999901',
    '2026-02-10T10:00:00-04:00', 1000.00, 'bank_transfer',
    'Pago parcial de febrero: queda pendiente R$ 1.000,00 (DATOS DE PRUEBA).'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Recibos de prueba (los PDF se generan en la aplicación con pdf-lib;
-- pdf_storage_path queda en NULL hasta que se genere el PDF)
-- ----------------------------------------------------------------------------
INSERT INTO public.rent_receipts (
  id, company_id, rent_payment_id, receipt_number, issued_at, status
) VALUES
  (
    '99999999-9999-9999-9999-999999999931',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999921',
    'REC-2025-0001', '2025-12-20T10:00:00-04:00', 'issued'
  ),
  (
    '99999999-9999-9999-9999-999999999932',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999922',
    'REC-2026-0001', '2026-01-09T10:00:00-04:00', 'issued'
  )
ON CONFLICT (company_id, receipt_number) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Liquidación al propietario — mes 2026-01 (ver la matemática arriba):
--   pagado por el inquilino R$ 2.000,00
--   − comisión 10 %            R$   200,00
--   − gastos autorizados       R$    50,00
--   = neto a transferir        R$ 1.750,00
-- ----------------------------------------------------------------------------
INSERT INTO public.owner_settlements (
  id, company_id, rental_contract_id, owner_id, reference_month,
  tenant_paid_value, commission_value, expenses_value, net_value,
  transfer_date, status
) VALUES (
  '99999999-9999-9999-9999-999999999941',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999901',
  '44444444-4444-4444-4444-444444444444',
  '2026-01',
  2000.00, 200.00, 50.00, 1750.00,
  '2026-01-15', 'paid'
)
ON CONFLICT (rental_contract_id, reference_month) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Comisión del corredor — mes 2026-01 (regla administración 10 %):
--   base R$ 2.000,00 × 10 % = R$ 200,00
-- Solo se crea si existe el broker de seed_005.
-- ----------------------------------------------------------------------------
INSERT INTO public.commissions (
  id, company_id, broker_id, commission_rule_id,
  source_type, source_id, base_value, percent, value, status, paid_at
)
SELECT
  '99999999-9999-9999-9999-999999999961',
  '11111111-1111-1111-1111-111111111111',
  b.id,
  '99999999-9999-9999-9999-999999999951',
  'administration',
  '99999999-9999-9999-9999-999999999901',
  2000.00, 10.00, 200.00, 'paid', '2026-01-15T10:00:00-04:00'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;
