-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 9
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002, 004, 005
-- y 007 y los seeds anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_003_crm.sql (propietaria e inquilino).
--   3. Aplicar supabase/seed/seed_004_inmuebles.sql (inmueble APT-0001).
--   4. Aplicar supabase/seed/seed_007_alquileres.sql (alquiler CAS-9007).
--   5. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), la propietaria
-- 44444444-4444-4444-4444-444444444444 ("María Propietaria de Prueba"),
-- el inquilino 66666666-6666-6666-666666666666 ("João Inquilino de
-- Prueba"), el inmueble de alquiler de seed_007
-- 99999999-9999-9999-9999-999999999991 ("CAS-9007") y su contrato de
-- alquiler 99999999-9999-9999-9999-999999999901 (R$ 2.000,00/mes).
-- La aprobación la registra la administradora de prueba
-- 22222222-2222-2222-2222-222222222222 ("Ana Administradora", creada
-- por supabase/seed/seed.local.sql para el arnés local).
--
-- Crea:
--   * 1 proyecto de reparación/inversión (mejora de cocina, concluido)
--   * 2 ítems, 1 presupuesto aprobado, 1 pago aprobado y
--     1 acuerdo de reembolso parcial al inquilino
--
-- TODOS LOS VALORES SON REDONDOS para verificar la matemática a mano:
--
-- Proyecto (inversión / mejora de cocina):
--   inversión inicial prevista (estimated_value)   R$ 1.000,00
--   ítem 1: pintura de la cocina    1 × R$   800,00 = R$   800,00
--   ítem 2: reparo de la grifería   1 × R$   400,00 = R$   400,00
--   suma de ítems                                 R$ 1.200,00
--   presupuesto aprobado (proveedor)              R$ 1.200,00
--   pago aprobado y registrado                    R$ 1.200,00
--   valor aprobado por Ana Administradora         R$ 1.200,00
--
-- Totales calculados (ver services/totals.ts):
--   inversión inicial                             R$ 1.000,00
--   gastos adicionales (pagado − estimado)        R$   200,00
--   total invertido (inicial + adicionales)       R$ 1.200,00
--   reembolsado al inquilino                      R$   500,00
--   saldo pendiente (invertido − reembolsado)     R$   700,00
--   fecha prevista de recuperación                2026-06-30
--
-- El valor de la inversión (R$ 1.200,00) NO es el valor del alquiler
-- (R$ 2.000,00/mes): son conceptos distintos y viven en tablas
-- distintas.
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING). Si
-- el inmueble o el alquiler de prueba no existen (porque no se
-- aplicaron los seeds previos), las inserciones dependientes
-- simplemente no crean filas.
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
-- Proyecto de prueba: mejora de la cocina del inmueble CAS-9007
-- (inversión, no reparación simple; vinculado al alquiler vigente).
-- Estado 'done': el trabajo terminó; el reembolso es parcial, así que
-- el acuerdo sigue 'active' y el estado derivado en la interfaz es
-- "Concluida" (pasa a "Reembolsada" solo cuando el saldo llega a cero).
-- ----------------------------------------------------------------------------
INSERT INTO public.repair_projects (
  id, company_id, property_id, owner_id, rental_contract_id,
  title, description, kind, status,
  estimated_value, actual_value, start_date, end_date,
  approved_by, approved_at, approved_value, created_by
) VALUES (
  '99999999-9999-9999-9999-999999999971',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999991',
  '44444444-4444-4444-4444-444444444444',
  '99999999-9999-9999-9999-999999999901',
  'Mejora de la cocina (DATOS DE PRUEBA)',
  'Pintura completa de la cocina y reparo de la grifería, como mejora del inmueble en alquiler (DATOS DE PRUEBA).',
  'investment', 'done',
  1000.00, 1200.00, '2026-02-01', '2026-02-15',
  '22222222-2222-2222-2222-222222222222', '2026-02-02T10:00:00-04:00', 1200.00,
  '22222222-2222-2222-2222-222222222222'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Ítems del proyecto (suma R$ 1.200,00 — ver la matemática arriba)
-- ----------------------------------------------------------------------------
INSERT INTO public.repair_items (
  id, company_id, repair_project_id, description,
  quantity, unit_value, total_value, status
) VALUES
  (
    '99999999-9999-9999-9999-999999999972',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999971',
    'Pintura de la cocina (DATOS DE PRUEBA)',
    1, 800.00, 800.00, 'done'
  ),
  (
    '99999999-9999-9999-9999-999999999973',
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999971',
    'Reparo de la grifería de la cocina (DATOS DE PRUEBA)',
    1, 400.00, 400.00, 'done'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Presupuesto aprobado (R$ 1.200,00). El documento queda como
-- "pendiente/..." porque el bucket `repair-documents` aún no existe en
-- el proyecto de Supabase: la aplicación lo muestra como comprobante
-- pendiente de subir y no inventa una URL.
-- ----------------------------------------------------------------------------
INSERT INTO public.repair_quotes (
  id, company_id, repair_project_id, supplier_id,
  value, valid_until, document_storage_path, status, notes
) VALUES (
  '99999999-9999-9999-9999-999999999974',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999971',
  NULL,
  1200.00, '2026-03-31',
  'pendiente/presupuesto-mejora-cocina.pdf',
  'approved',
  'Presupuesto aprobado por la propietaria (DATOS DE PRUEBA).'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Pago aprobado y registrado (manual; la plataforma NUNCA simula pagos).
-- El comprobante queda como "pendiente/..." por el mismo motivo que el
-- presupuesto (ver arriba).
-- ----------------------------------------------------------------------------
INSERT INTO public.repair_payments (
  id, company_id, repair_project_id, paid_at, value,
  payment_method, paid_by, receipt_storage_path
) VALUES (
  '99999999-9999-9999-9999-999999999975',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999971',
  '2026-02-15T10:00:00-04:00', 1200.00,
  'bank_transfer',
  '22222222-2222-2222-2222-222222222222',
  'pendiente/comprobante-pago-mejora-cocina.pdf'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Acuerdo de reembolso parcial al inquilino (João Inquilino de Prueba):
--   invertido    R$ 1.200,00
--   reembolsado  R$   500,00
--   saldo        R$   700,00  (1.200,00 − 500,00)
--   recuperación prevista: 2026-06-30
-- ----------------------------------------------------------------------------
INSERT INTO public.reimbursement_agreements (
  id, company_id, repair_project_id, rental_contract_id, recipient_id,
  invested_value, reimbursed_value, balance_value,
  expected_recovery_date, status, terms
) VALUES (
  '99999999-9999-9999-9999-999999999976',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999971',
  '99999999-9999-9999-9999-999999999901',
  '66666666-6666-6666-6666-666666666666',
  1200.00, 500.00, 700.00,
  '2026-06-30', 'active',
  'El propietario reembolsa al inquilino la mejora en cuotas (DATOS DE PRUEBA).'
)
ON CONFLICT (id) DO NOTHING;
