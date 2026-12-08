-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed de la Etapa 11
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona, proceso ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001, 002, 003, 005
-- y 007 y los seeds anteriores):
--   1. Aplicar supabase/seed/seed.sql (empresa de demostración).
--   2. Aplicar supabase/seed/seed_003_crm.sql (demandante y demandado).
--   3. Aplicar supabase/seed/seed_005_corredores_visitas.sql (perito).
--   4. Aplicar supabase/seed/seed_007_alquileres.sql (inmueble CAS-9007).
--   5. Aplicar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql (UUID fijo
-- 11111111-1111-1111-1111-111111111111), la demandante
-- 44444444-4444-4444-4444-444444444444 ("María Propietaria de Prueba"),
-- el demandado 66666666-6666-6666-6666-666666666666 ("João Inquilino de
-- Prueba"), el perito 66666666-6666-6666-6666-666666666666 (corredor de
-- seed_005, misma UUID que el contacto del demandado pero en otra
-- tabla — mismo precedente confuso ya registrado en STAGE_LOG para la
-- Ola 3) y el inmueble CAS-9007 de seed_007
-- 99999999-9999-9999-9999-999999999991.
--
-- Crea:
--   * 2 contactos abogados de prueba (con perfil `lawyer`)
--   * 1 expediente judicial de prueba (proceso 0001234-56.2026.8.12.0001)
--   * 2 quesitos (1 pendiente, 1 respondido)
--   * 3 andamientos: 2 plazos (1 próximo, 1 vencido) + 1 protocolo
--   * 2 diligencias (1 realizada, 1 agendada) sobre el inmueble CAS-9007
--   * 1 referencia de laudo en borrador (ruta "pendiente/…", sin PDF
--     real: el bucket `case-documents` aún no existe)
--
-- Honorarios de prueba: R$ 3.500,00, estado 'pending'. Es SOLO el
-- valor que se introduce en este seed de prueba; la plataforma nunca
-- inventa honorarios ni calcula valores por defecto.
--
-- Fechas relativas al 2026-12-08 (fecha del seed):
--   nombramiento: 2026-11-20
--   plazo vencido: 2026-12-01 17:00 (antes de hoy -> "Vencido")
--   plazo próximo: 2026-12-20 17:00 (después de hoy -> "Próximo")
--
-- Todas las inserciones son idempotentes (ON CONFLICT DO NOTHING) y
-- las dependientes del perito o del inmueble usan INSERT ... SELECT
-- ... WHERE EXISTS: si esos registros de prueba no existen (porque no
-- se aplicaron los seeds previos), las inserciones dependientes
-- simplemente no crean filas en lugar de romper el seed.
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
-- Abogados de prueba (contactos con perfil `lawyer`).
-- ----------------------------------------------------------------------------
INSERT INTO public.contacts (
  id, company_id, type, full_name, phone, email,
  address_neighborhood, address_city, address_state,
  origin, status, notes
) VALUES
  (
    '99999999-9999-9999-9999-999999999981',
    '11111111-1111-1111-1111-111111111111',
    'person',
    'Ana Abogada de Prueba (DATOS DE PRUEBA)',
    '+55 67 99999-1111', 'ana.abogada@ejemplo.invalid',
    'Centro', 'Campo Grande', 'MS',
    'referral', 'active',
    'Abogada de la parte demandante (DATOS DE PRUEBA).'
  ),
  (
    '99999999-9999-9999-9999-999999999982',
    '11111111-1111-1111-1111-111111111111',
    'person',
    'Bruno Abogado de Prueba (DATOS DE PRUEBA)',
    '+55 67 99999-2222', 'bruno.abogado@ejemplo.invalid',
    'Centro', 'Campo Grande', 'MS',
    'referral', 'active',
    'Abogado de la parte demandada (DATOS DE PRUEBA).'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contact_profiles (company_id, contact_id, role, notes) VALUES
  (
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999981',
    'lawyer', 'Abogada de la demandante (prueba).'
  ),
  (
    '11111111-1111-1111-1111-111111111111',
    '99999999-9999-9999-9999-999999999982',
    'lawyer', 'Abogado del demandado (prueba).'
  )
ON CONFLICT (company_id, contact_id, role) DO NOTHING;

-- ----------------------------------------------------------------------------
-- El perito es el corredor de seed_005 (id 66666666-…-666666666666).
-- Si el seed_005 no se aplicó (o el perfil 3333… no existe), la fila
-- del corredor no existe; se reintenta aquí con el mismo patrón de
-- seed_004/seed_005 para que el expediente pueda referenciarlo.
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

-- ----------------------------------------------------------------------------
-- Expediente judicial de prueba.
--   proceso: 0001234-56.2026.8.12.0001
--   tribunal: Tribunal de Justiça de Mato Grosso do Sul (DATOS DE PRUEBA)
--   vara: 1ª Vara Cível — comarca: Campo Grande - MS
--   objeto: evaluación del valor de mercado del inmueble CAS-9007
--   honorarios: R$ 3.500,00 (pendientes) — valor de prueba, introducido
--     aquí a mano; no es un cálculo ni un valor real.
--   laudo: borrador (laudo_status 'draft'); la ruta del informe queda
--     como "pendiente/..." porque el bucket `case-documents` aún no
--     existe: la aplicación lo muestra como documento pendiente de
--     subir y no inventa una URL ni un PDF.
-- ----------------------------------------------------------------------------
INSERT INTO public.judicial_cases (
  id, company_id, case_number, court, vara, comarca,
  plaintiff_id, defendant_id, plaintiff_lawyer_id, defendant_lawyer_id,
  expert_id, appointment_date, object,
  fees_value, fees_status, report_storage_path,
  status, laudo_status, laudo_draft
)
SELECT
  '99999999-9999-9999-9999-999999999980',
  '11111111-1111-1111-1111-111111111111',
  '0001234-56.2026.8.12.0001',
  'Tribunal de Justiça de Mato Grosso do Sul (DATOS DE PRUEBA)',
  '1ª Vara Cível',
  'Campo Grande - MS',
  '44444444-4444-4444-4444-444444444444',
  '66666666-6666-6666-6666-666666666666',
  '99999999-9999-9999-9999-999999999981',
  '99999999-9999-9999-9999-999999999982',
  '66666666-6666-6666-6666-666666666666',
  '2026-11-20',
  'Avaliação do valor de mercado do imóvel CAS-9007 (DATOS DE PRUEBA).',
  3500.00, 'pending',
  'pendiente/laudo-borrador-0001234-56.2026.8.12.0001.pdf',
  'active', 'draft',
  '{"introduccion": "Laudo pericial de prueba: objeto, quesitos y diligencias del expediente 0001234-56.2026.8.12.0001 (DATOS DE PRUEBA).", "metodologia": "Sección de prueba redactada a mano en el seed; el perito debe revisarla antes de aprobar el laudo (DATOS DE PRUEBA).", "conclusion": "", "aclaraciones": ""}'::jsonb
WHERE EXISTS (
  SELECT 1 FROM public.brokers
  WHERE id = '66666666-6666-6666-6666-666666666666'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Quesitos (2): uno pendiente de la demandante y uno respondido del
-- perito. La respuesta es texto de prueba escrito a mano; la
-- plataforma no redacta respuestas.
-- ----------------------------------------------------------------------------
INSERT INTO public.case_questions (
  id, company_id, judicial_case_id, asked_by,
  question_text, answer_text, status, sort_order
)
SELECT
  '99999999-9999-9999-9999-999999999983',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'plaintiff',
  '¿Cuál es el valor de mercado actual del inmueble objeto de la pericia? (DATOS DE PRUEBA)',
  NULL, 'pending', 1
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.case_questions (
  id, company_id, judicial_case_id, asked_by,
  question_text, answer_text, status, sort_order
)
SELECT
  '99999999-9999-9999-9999-999999999984',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'expert',
  '¿El inmueble presenta mejoras que alteren su valor de mercado? (DATOS DE PRUEBA)',
  'Respuesta de prueba escrita a mano: la cocina fue reformada en 2026 (ver diligencia de inspección). El valor se concluye en el laudo, no en esta respuesta (DATOS DE PRUEBA).',
  'answered', 2
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Andamientos (3): dos plazos y un protocolo.
--   * Plazo PRÓXIMO (2026-12-20 17:00): entrega del laudo.
--   * Plazo VENCIDO (2026-12-01 17:00): presentación de quesitos
--     complementarios — sin atender (deadline_resolved_at NULL).
--   * Protocolo (sin plazo): nombramiento del perito.
-- ----------------------------------------------------------------------------
INSERT INTO public.case_proceedings (
  id, company_id, judicial_case_id, type, description,
  occurred_at, deadline_at, document_storage_path, created_by
)
SELECT
  '99999999-9999-9999-9999-999999999985',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'deadline',
  'Plazo para la entrega del laudo pericial (DATOS DE PRUEBA).',
  '2026-11-25T10:00:00-04:00',
  '2026-12-20T17:00:00-04:00',
  NULL,
  '22222222-2222-2222-2222-222222222222'
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.case_proceedings (
  id, company_id, judicial_case_id, type, description,
  occurred_at, deadline_at, document_storage_path, created_by
)
SELECT
  '99999999-9999-9999-9999-999999999986',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'deadline',
  'Plazo para la presentación de quesitos complementarios (DATOS DE PRUEBA).',
  '2026-11-25T10:00:00-04:00',
  '2026-12-01T17:00:00-04:00',
  NULL,
  '22222222-2222-2222-2222-222222222222'
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.case_proceedings (
  id, company_id, judicial_case_id, type, description,
  occurred_at, deadline_at, document_storage_path, created_by
)
SELECT
  '99999999-9999-9999-9999-999999999987',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'filing',
  'Nombramiento del perito y aceptación del encargo (DATOS DE PRUEBA).',
  '2026-11-20T09:00:00-04:00',
  NULL,
  'pendiente/nombramiento-perito.pdf',
  '22222222-2222-2222-2222-222222222222'
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Diligencias (2) sobre el inmueble CAS-9007:
--   * Inspección realizada el 2026-12-02 (done).
--   * Medición agendada para el 2026-12-15 (scheduled).
-- ----------------------------------------------------------------------------
INSERT INTO public.case_diligences (
  id, company_id, judicial_case_id, type, description,
  scheduled_at, done_at, status, property_id
)
SELECT
  '99999999-9999-9999-9999-999999999988',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'inspection',
  'Inspección del inmueble CAS-9007: estado general, cocina reformada (DATOS DE PRUEBA).',
  '2026-12-02T09:00:00-04:00',
  '2026-12-02T11:30:00-04:00',
  'done',
  '99999999-9999-9999-9999-999999999991'
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
AND EXISTS (
  SELECT 1 FROM public.properties
  WHERE id = '99999999-9999-9999-9999-999999999991'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.case_diligences (
  id, company_id, judicial_case_id, type, description,
  scheduled_at, done_at, status, property_id
)
SELECT
  '99999999-9999-9999-9999-999999999989',
  '11111111-1111-1111-1111-111111111111',
  '99999999-9999-9999-9999-999999999980',
  'measurement',
  'Medición de las áreas del inmueble CAS-9007 (DATOS DE PRUEBA).',
  '2026-12-15T09:00:00-04:00',
  NULL,
  'scheduled',
  '99999999-9999-9999-9999-999999999991'
WHERE EXISTS (
  SELECT 1 FROM public.judicial_cases
  WHERE id = '99999999-9999-9999-9999-999999999980'
)
AND EXISTS (
  SELECT 1 FROM public.properties
  WHERE id = '99999999-9999-9999-9999-999999999991'
)
ON CONFLICT (id) DO NOTHING;
