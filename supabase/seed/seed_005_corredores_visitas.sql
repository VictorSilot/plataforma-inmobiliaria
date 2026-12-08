-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 5
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, inmueble ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002 y 005):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Crear los perfiles de prueba (en el arnés local lo hace
--      supabase/seed/seed.local.sql; en Supabase, los usuarios se crean
--      desde la aplicación y se unen a la empresa demo).
--   3. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111) y los perfiles de prueba de
-- seed.local.sql:
--   * Carlos Corretor — 33333333-3333-3333-3333-333333333333 (rol corredor)
--   * Ana Administradora — 22222222-2222-2222-2222-222222222222 (rol administrador)
--
-- Crea: 2 contactos de prueba, 2 inmuebles de prueba, 2 corredores de
-- prueba (uno activo y uno inactivo) y 5 visitas de prueba en estados
-- distintos (agendada, confirmada, realizada con resultado, cancelada y
-- no asistió). Las inserciones de corredores y visitas usan INSERT ...
-- SELECT sobre los perfiles: si los perfiles de prueba no existen, esas
-- filas simplemente no se crean (las visitas dependen de que existan los
-- corredores). Todas las inserciones son idempotentes
-- (ON CONFLICT DO NOTHING).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Contactos de prueba (propietaria y comprador)
-- ----------------------------------------------------------------------------
INSERT INTO public.contacts (
  id, company_id, type, full_name, phone, email, status
) VALUES
  (
    '44444444-4444-4444-4444-444444444444',
    '11111111-1111-1111-1111-111111111111',
    'person', 'Propietaria Prueba (DATOS DE PRUEBA)',
    '+55 67 99999-4444', 'propietaria.prueba@inmobiliaria-demo.invalid', 'active'
  ),
  (
    '44444444-4444-4444-4444-444444444445',
    '11111111-1111-1111-1111-111111111111',
    'person', 'Comprador Prueba (DATOS DE PRUEBA)',
    '+55 67 99999-4445', 'comprador.prueba@inmobiliaria-demo.invalid', 'prospect'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Inmuebles de prueba (para las visitas)
-- ----------------------------------------------------------------------------
INSERT INTO public.properties (
  id, company_id, code, title, type, purpose, status, owner_id,
  address_neighborhood, address_city, address_state, bedrooms, bathrooms, garages,
  sale_price
) VALUES
  (
    '55555555-5555-5555-5555-555555555555',
    '11111111-1111-1111-1111-111111111111',
    'APT-9001', 'Apartamento de prueba en el centro (DATOS DE PRUEBA)',
    'apartment', 'sale', 'available',
    '44444444-4444-4444-4444-444444444444',
    'Centro', 'Campo Grande', 'MS', 2, 1, 1, 350000.00
  ),
  (
    '55555555-5555-5555-5555-555555555556',
    '11111111-1111-1111-1111-111111111111',
    'CAS-9002', 'Casa de prueba en el barrio (DATOS DE PRUEBA)',
    'house', 'sale', 'available',
    '44444444-4444-4444-4444-444444444444',
    'Jardim dos Estados', 'Campo Grande', 'MS', 3, 2, 2, 520000.00
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Corredores de prueba (solo si existen los perfiles de seed.local.sql)
-- ----------------------------------------------------------------------------
INSERT INTO public.brokers (
  id, company_id, user_id, creci, creci_state, specialties, status, hired_at
)
SELECT
  '66666666-6666-6666-6666-666666666666',
  '11111111-1111-1111-1111-111111111111',
  p.id, '012345', 'MS', ARRAY['sale', 'rent'], 'active', '2025-01-15'
FROM public.profiles p
WHERE p.id = '33333333-3333-3333-3333-333333333333'
ON CONFLICT (company_id, user_id) DO NOTHING;

INSERT INTO public.brokers (
  id, company_id, user_id, creci, creci_state, specialties, status, hired_at
)
SELECT
  '66666666-6666-6666-6666-666666666667',
  '11111111-1111-1111-1111-111111111111',
  p.id, '065432', 'MS', ARRAY['appraisal'], 'inactive', '2024-06-01'
FROM public.profiles p
WHERE p.id = '22222222-2222-2222-2222-222222222222'
ON CONFLICT (company_id, user_id) DO NOTHING;

-- NOTA: la captación de prueba de seed_004 ya referencia a este corredor
-- (seed_004 inserta la fila del corredor antes de la captación, porque
-- captures.broker_id es NOT NULL). No hace falta reasignación aquí.

-- ----------------------------------------------------------------------------
-- Visitas de prueba (solo si existen los corredores de arriba).
-- Fechas relativas a "ahora" para que la agenda siempre tenga visitas
-- próximas y pasadas: agendada mañana 10:00, confirmada en 2 días 15:00,
-- realizada ayer 11:00 con resultado, cancelada mañana 16:00 y no
-- asistió hace 2 días 09:00.
-- ----------------------------------------------------------------------------
INSERT INTO public.visits (
  id, company_id, property_id, client_id, broker_id,
  scheduled_at, duration_minutes, status,
  outcome, interest_level, proposal_value, feedback, next_action, next_action_at,
  created_by
)
SELECT
  '77777777-7777-7777-7777-777777777771',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555555',
  '44444444-4444-4444-4444-444444444445',
  b.id,
  date_trunc('day', now()) + interval '1 day 10 hours',
  60, 'scheduled',
  NULL, NULL, NULL, NULL, NULL, NULL,
  '22222222-2222-2222-2222-222222222222'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.visits (
  id, company_id, property_id, client_id, broker_id,
  scheduled_at, duration_minutes, status,
  outcome, interest_level, proposal_value, feedback, next_action, next_action_at,
  created_by
)
SELECT
  '77777777-7777-7777-7777-777777777772',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555556',
  '44444444-4444-4444-4444-444444444445',
  b.id,
  date_trunc('day', now()) + interval '2 days 15 hours',
  60, 'confirmed',
  NULL, NULL, NULL, NULL, NULL, NULL,
  '22222222-2222-2222-2222-222222222222'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.visits (
  id, company_id, property_id, client_id, broker_id,
  scheduled_at, duration_minutes, status,
  outcome, interest_level, proposal_value, feedback, next_action, next_action_at,
  created_by
)
SELECT
  '77777777-7777-7777-7777-777777777773',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555555',
  '44444444-4444-4444-4444-444444444445',
  b.id,
  date_trunc('day', now()) - interval '13 hours',
  60, 'done',
  'interested', 'high', 340000.00,
  'Al cliente le gustó el apartamento; pidió pensar la propuesta.',
  'Enviar propuesta por escrito', date_trunc('day', now()) + interval '2 days 9 hours',
  '22222222-2222-2222-2222-222222222222'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.visits (
  id, company_id, property_id, client_id, broker_id,
  scheduled_at, duration_minutes, status,
  outcome, interest_level, proposal_value, feedback, next_action, next_action_at,
  created_by
)
SELECT
  '77777777-7777-7777-7777-777777777774',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555556',
  '44444444-4444-4444-4444-444444444445',
  b.id,
  date_trunc('day', now()) + interval '1 day 16 hours',
  60, 'cancelled',
  NULL, NULL, NULL, 'El cliente canceló por teléfono; reagendar la próxima semana.',
  'Llamar al cliente para reagendar', date_trunc('day', now()) + interval '3 days 9 hours',
  '22222222-2222-2222-2222-222222222222'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.visits (
  id, company_id, property_id, client_id, broker_id,
  scheduled_at, duration_minutes, status,
  outcome, interest_level, proposal_value, feedback, next_action, next_action_at,
  created_by
)
SELECT
  '77777777-7777-7777-7777-777777777775',
  '11111111-1111-1111-1111-111111111111',
  '55555555-5555-5555-5555-555555555556',
  '44444444-4444-4444-4444-444444444445',
  b.id,
  date_trunc('day', now()) - interval '1 day 15 hours',
  60, 'no_show',
  'no_answer', NULL, NULL, 'El cliente no asistió ni contestó el teléfono.',
  'Intentar contacto por WhatsApp', date_trunc('day', now()) + interval '1 day 9 hours',
  '22222222-2222-2222-2222-222222222222'
FROM public.brokers b
WHERE b.id = '66666666-6666-6666-6666-666666666666'
ON CONFLICT (id) DO NOTHING;
