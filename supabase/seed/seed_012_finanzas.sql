-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 12
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002, 007, 009
-- y 012 y los seeds anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_007_alquileres.sql (alquiler CAS-9007,
--      pagos de alquiler y liquidación 2026-01).
--   3. Aplicar supabase/seed/seed_009_reparaciones.sql (pago de
--      reparación de la cocina).
--   4. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), la propietaria
-- 44444444-4444-4444-4444-444444444444 ("María Propietaria de Prueba"),
-- el inquilino 66666666-6666-6666-6666-666666666666 ("João Inquilino de
-- Prueba"), los pagos de alquiler de seed_007 y el pago de reparación
-- de seed_009.
--
-- Crea:
--   * 2 cuentas (Caja y Banco — Cuenta corriente)
--   * 6 categorías de ejemplo (3 de ingreso, 2 de gasto, 1 de
--     transferencia). Son EJEMPLOS DE PRUEBA, no categorías por
--     defecto del sistema: cada empresa define las suyas.
--   * 8 movimientos, de los cuales 5 están pagados (mueven caja) y 3
--     pendientes (no mueven caja). Dos de los pagados son dinero de
--     terceros (cobros de alquiler) y el repasse es salida de terceros.
--   * Los enlaces de vuelta (financial_transaction_id) en los 2 pagos
--     de alquiler, el pago de reparación y la liquidación 2026-01.
--   * 3 resúmenes mensuales derivados (monthly_results).
--
-- TODOS LOS VALORES SON REDONDOS para verificar la matemática a mano.
-- La plataforma NUNCA simula pagos: los movimientos "pagados" de
-- este seed son registros de pagos ya realizados en los seeds 007/009
-- o gastos de ejemplo; los pendientes son cuentas por cobrar/pagar.
--
-- == Matemática verificada a mano (solo movimientos con status 'paid'
-- == y paid_at dentro del mes; los 'pending' NO mueven caja) ==
--
-- Diciembre 2025 (mes 2025-12):
--   cobro alquiler dic (terceros, entrada)   + R$ 2.046,67
--   ingresos propios                          R$     0,00
--   gastos propios                            R$     0,00
--   entradas de terceros                      R$ 2.046,67
--   salidas a terceros                        R$     0,00
--   resultado propio (neto)                   R$     0,00
--
-- Enero 2026 (mes 2026-01):
--   cobro alquiler ene (terceros, entrada)   + R$ 2.000,00
--   repasse a propietaria (terceros, salida) − R$ 1.750,00
--   comisión administración (propio, ingreso)+ R$   200,00
--   ingresos propios                          R$   200,00
--   gastos propios                            R$     0,00
--   entradas de terceros                      R$ 2.000,00
--   salidas a terceros                        R$ 1.750,00
--   resultado propio (neto)                   R$   200,00
--   neto de terceros del mes (2.000,00 − 1.750,00)
--                                          R$   250,00
--
-- Febrero 2026 (mes 2026-02):
--   pago reparación cocina (propio, gasto)   − R$ 1.200,00
--   material de oficina (propio, gasto)      − R$   120,00
--   ingresos propios                          R$     0,00
--   gastos propios                            R$ 1.320,00
--   entradas de terceros                      R$     0,00
--   salidas a terceros                        R$     0,00
--   resultado propio (neto)                   R$ −1.320,00
--
-- Pendientes (NO entran en flujo de caja ni en saldos):
--   por cobrar: saldo alquiler feb  R$ 1.000,00 (terceros, vence
--     2026-02-10) — VENCIDA a la fecha de ejecución del seed.
--   por pagar: energía eléctrica    R$   350,00 (propio, vence
--     2026-11-30) — VENCIDA a la fecha de ejecución del seed.
--
-- == Saldos de cuenta (saldo inicial + movimientos 'paid') ==
--   Banco — Cuenta corriente:
--     inicial 10.000,00 + 2.046,67 + 2.000,00 − 1.750,00 + 200,00
--       − 1.200,00 = R$ 11.296,67
--   Caja:
--     inicial 500,00 − 120,00 = R$ 380,00
--   Total en caja: R$ 11.676,67
--     de los cuales dinero propio: R$ 9.380,00 y dinero de terceros
--     en tránsito: R$ 2.296,67. Comprobación:
--       propio: saldos iniciales 10.500,00 + ingresos propios pagados
--         200,00 − gastos propios pagados 1.320,00 = 9.380,00
--       terceros: entradas pagadas 2.046,67 + 2.000,00 − salidas
--         pagadas 1.750,00 = 2.296,67
--       total: 9.380,00 + 2.296,67 = 11.676,67
--   NOTA: el desglose propio/terceros del saldo total es una lectura
--   del seed, no un campo guardado: la aplicación calcula el saldo
--   por cuenta y el flujo por mes y por tipo de dinero.
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING y
-- UPDATE con WHERE por id). Si los pagos de seed_007/009 no existen
-- (porque no se aplicaron los seeds previos), las inserciones de
-- movimientos que los referencian y los UPDATE de enlace simplemente
-- no crean filas / no actualizan nada.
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
-- Cuentas de prueba (serie 9999...98x)
-- ----------------------------------------------------------------------------
INSERT INTO public.accounts (
  id, company_id, name, type, bank_name, initial_balance, is_active
) VALUES
  (
    '99999999-9999-9999-9999-999999999981',
    '11111111-1111-1111-1111-111111111111',
    'Caja (DATOS DE PRUEBA)',
    'cash', NULL, 500.00, true
  ),
  (
    '99999999-9999-9999-9999-999999999982',
    '11111111-1111-1111-1111-111111111111',
    'Banco — Cuenta corriente (DATOS DE PRUEBA)',
    'bank', 'Banco de Prueba', 10000.00, true
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Categorías de ejemplo — *** EJEMPLOS DE PRUEBA ***
-- No son valores por defecto del sistema: cada empresa debe definir
-- sus propias categorías en /finanzas (la interfaz no crea ninguna
-- categoría sola). `is_system` queda en false: son datos de prueba.
-- ----------------------------------------------------------------------------
INSERT INTO public.financial_categories (
  id, company_id, name, type, parent_id, is_system
) VALUES
  (
    '99999999-9999-9999-9999-999999999991',
    '11111111-1111-1111-1111-111111111111',
    'Alquiler recibido (DATOS DE PRUEBA)', 'income', NULL, false
  ),
  (
    '99999999-9999-9999-9999-999999999992',
    '11111111-1111-1111-1111-111111111111',
    'Comisión de administración (DATOS DE PRUEBA)', 'income', NULL, false
  ),
  (
    '99999999-9999-9999-9999-999999999993',
    '11111111-1111-1111-1111-111111111111',
    'Reparación / mantenimiento (DATOS DE PRUEBA)', 'expense', NULL, false
  ),
  (
    '99999999-9999-9999-9999-999999999994',
    '11111111-1111-1111-1111-111111111111',
    'Servicios y oficina (DATOS DE PRUEBA)', 'expense', NULL, false
  ),
  (
    '99999999-9999-9999-9999-999999999995',
    '11111111-1111-1111-1111-111111111111',
    'Repasse a propietario (DATOS DE PRUEBA)', 'transfer', NULL, false
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Movimientos de prueba (serie 9999...9ax)
-- Claves de deduplicación (related_entity_type, related_entity_id):
--   'rent_payment'                -> cobro de alquiler (seed_007)
--   'repair_payment'              -> pago de reparación (seed_009)
--   'owner_settlement'            -> repasse de la liquidación (seed_007)
--   'owner_settlement_commission' -> comisión propia de la liquidación
--   'rent_charge'                 -> saldo pendiente de un cargo (seed_007)
-- Solo se inserta el movimiento si su origen existe (SELECT ... WHERE
-- EXISTS), para que el seed no falle si faltan los seeds previos.
-- ----------------------------------------------------------------------------

-- 1. Cobro de alquiler diciembre 2025 (terceros, pagado 2025-12-20):
--    R$ 2.046,67 = alquiler 2.000,00 + multa 40,00 + interés 6,67.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a1',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999991',
  'receivable', 'third_party',
  'Cobro de alquiler diciembre 2025 — CAS-9007 (DATOS DE PRUEBA)',
  2046.67, '2025-12-10', '2025-12-20T10:00:00-04:00', 'paid',
  'rent_payment', '99999999-9999-9999-9999-999999999921',
  '66666666-6666-6666-6666-666666666666', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.rent_payments
  WHERE id = '99999999-9999-9999-9999-999999999921'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Cobro de alquiler enero 2026 (terceros, pagado 2026-01-09): R$ 2.000,00.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a2',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999991',
  'receivable', 'third_party',
  'Cobro de alquiler enero 2026 — CAS-9007 (DATOS DE PRUEBA)',
  2000.00, '2026-01-10', '2026-01-09T10:00:00-04:00', 'paid',
  'rent_payment', '99999999-9999-9999-9999-999999999922',
  '66666666-6666-6666-6666-666666666666', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.rent_payments
  WHERE id = '99999999-9999-9999-9999-999999999922'
)
ON CONFLICT (id) DO NOTHING;

-- 3. Repasse a la propietaria, liquidación 2026-01 (terceros, pagado
--    2026-01-15): neto R$ 1.750,00 = 2.000,00 − comisión 200,00 − gastos 50,00.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a3',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999995',
  'payable', 'third_party',
  'Repasse a propietaria — liquidación enero 2026, CAS-9007 (DATOS DE PRUEBA)',
  1750.00, '2026-01-15', '2026-01-15T10:00:00-04:00', 'paid',
  'owner_settlement', '99999999-9999-9999-9999-999999999941',
  '44444444-4444-4444-4444-444444444444', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.owner_settlements
  WHERE id = '99999999-9999-9999-9999-999999999941'
)
ON CONFLICT (id) DO NOTHING;

-- 4. Comisión de administración, liquidación 2026-01 (propio, pagado
--    2026-01-15): 10 % × R$ 2.000,00 = R$ 200,00.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a4',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999992',
  'income', 'own',
  'Comisión de administración — liquidación enero 2026, CAS-9007 (DATOS DE PRUEBA)',
  200.00, '2026-01-15', '2026-01-15T10:00:00-04:00', 'paid',
  'owner_settlement_commission', '99999999-9999-9999-9999-999999999941',
  '44444444-4444-4444-4444-444444444444', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.owner_settlements
  WHERE id = '99999999-9999-9999-9999-999999999941'
)
ON CONFLICT (id) DO NOTHING;

-- 5. Pago de la reparación de la cocina (propio, pagado 2026-02-15):
--    R$ 1.200,00 (ítems 800,00 + 400,00, seed_009).
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a5',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999993',
  'expense', 'own',
  'Pago de la mejora de la cocina — CAS-9007 (DATOS DE PRUEBA)',
  1200.00, '2026-02-15', '2026-02-15T10:00:00-04:00', 'paid',
  'repair_payment', '99999999-9999-9999-9999-999999999975',
  '44444444-4444-4444-4444-444444444444', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.repair_payments
  WHERE id = '99999999-9999-9999-9999-999999999975'
)
ON CONFLICT (id) DO NOTHING;

-- 6. Material de oficina (propio, pagado 2026-02-05): R$ 120,00.
--    Movimiento manual sin origen en otro módulo.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
) VALUES (
  '99999999-9999-9999-9999-9999999999a6',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999981',
  '99999999-9999-9999-9999-999999999994',
  'expense', 'own',
  'Material de oficina (DATOS DE PRUEBA)',
  120.00, '2026-02-05', '2026-02-05T10:00:00-04:00', 'paid',
  NULL, NULL, NULL, 'BRL'
)
ON CONFLICT (id) DO NOTHING;

-- 7. Saldo pendiente del alquiler de febrero 2026 (terceros, POR COBRAR):
--    R$ 1.000,00 = esperado 2.000,00 − pagado 1.000,00 (seed_007).
--    Pendiente: NO mueve caja ni entra en el flujo de caja.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
)
SELECT
  '99999999-9999-9999-9999-9999999999a7',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999991',
  'receivable', 'third_party',
  'Saldo pendiente del alquiler de febrero 2026 — CAS-9007 (DATOS DE PRUEBA)',
  1000.00, '2026-02-10', NULL, 'pending',
  'rent_charge', '99999999-9999-9999-9999-999999999913',
  '66666666-6666-6666-6666-666666666666', 'BRL'
WHERE EXISTS (
  SELECT 1 FROM public.rent_charges
  WHERE id = '99999999-9999-9999-9999-999999999913'
)
ON CONFLICT (id) DO NOTHING;

-- 8. Energía eléctrica de la oficina (propio, POR PAGAR): R$ 350,00,
--    vence 2026-11-30 — VENCIDA a la fecha de ejecución del seed.
--    Pendiente: NO mueve caja ni entra en el flujo de caja.
INSERT INTO public.financial_transactions (
  id, company_id, account_id, category_id, transaction_type, money_type,
  description, value, due_date, paid_at, status,
  related_entity_type, related_entity_id, contact_id, currency
) VALUES (
  '99999999-9999-9999-9999-9999999999a8',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999982',
  '99999999-9999-9999-9999-999999999994',
  'expense', 'own',
  'Energía eléctrica de la oficina — noviembre (DATOS DE PRUEBA)',
  350.00, '2026-11-30', NULL, 'pending',
  NULL, NULL, NULL, 'BRL'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Enlaces de vuelta: cada origen apunta a su transacción única (§1.4).
-- Si el origen o la transacción no existen, el UPDATE no toca filas.
-- ----------------------------------------------------------------------------
UPDATE public.rent_payments
SET financial_transaction_id = '99999999-9999-9999-9999-9999999999a1'
WHERE id = '99999999-9999-9999-9999-999999999921'
  AND EXISTS (SELECT 1 FROM public.financial_transactions WHERE id = '99999999-9999-9999-9999-9999999999a1');

UPDATE public.rent_payments
SET financial_transaction_id = '99999999-9999-9999-9999-9999999999a2'
WHERE id = '99999999-9999-9999-9999-999999999922'
  AND EXISTS (SELECT 1 FROM public.financial_transactions WHERE id = '99999999-9999-9999-9999-9999999999a2');

UPDATE public.repair_payments
SET financial_transaction_id = '99999999-9999-9999-9999-9999999999a5'
WHERE id = '99999999-9999-9999-9999-999999999975'
  AND EXISTS (SELECT 1 FROM public.financial_transactions WHERE id = '99999999-9999-9999-9999-9999999999a5');

UPDATE public.owner_settlements
SET financial_transaction_id = '99999999-9999-9999-9999-9999999999a3'
WHERE id = '99999999-9999-9999-9999-999999999941'
  AND EXISTS (SELECT 1 FROM public.financial_transactions WHERE id = '99999999-9999-9999-9999-9999999999a3');

-- ----------------------------------------------------------------------------
-- Resúmenes mensuales derivados (ver la matemática en el encabezado).
-- Son DERIVADOS: la aplicación puede recalcularlos con
-- services/reports.ts (recalculateMonthlyResult) y debe obtener los
-- mismos valores.
--   2025-12: propio 0,00 / 0,00; terceros 2.046,67 / 0,00; neto 0,00
--   2026-01: propio 200,00 / 0,00; terceros 2.000,00 / 1.750,00; neto 200,00
--   2026-02: propio 0,00 / 1.320,00; terceros 0,00 / 0,00; neto −1.320,00
-- ----------------------------------------------------------------------------
INSERT INTO public.monthly_results (
  id, company_id, reference_month,
  total_income, total_expense,
  total_third_party_in, total_third_party_out, net_result
) VALUES
  (
    '99999999-9999-9999-9999-9999999999b1',
    '11111111-1111-1111-1111-111111111111', '2025-12',
    0.00, 0.00, 2046.67, 0.00, 0.00
  ),
  (
    '99999999-9999-9999-9999-9999999999b2',
    '11111111-1111-1111-1111-111111111111', '2026-01',
    200.00, 0.00, 2000.00, 1750.00, 200.00
  ),
  (
    '99999999-9999-9999-9999-9999999999b3',
    '11111111-1111-1111-1111-111111111111', '2026-02',
    0.00, 1320.00, 0.00, 0.00, -1320.00
  )
ON CONFLICT (company_id, reference_month) DO NOTHING;
