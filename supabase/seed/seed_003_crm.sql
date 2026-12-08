-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Datos de prueba CRM (Etapa 3)
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ninguna empresa, persona ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001–003 y el seed
-- principal supabase/seed/seed.sql):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Reutiliza la empresa de demostración (UUID fijo
-- 11111111-1111-1111-1111-111111111111) de supabase/seed/seed.sql.
-- Las interacciones y tareas dejan user_id en NULL: el seed principal no
-- crea perfiles (los usuarios de prueba se crean desde la aplicación o
-- con supabase/seed/seed.local.sql). Los documentos solo guardan
-- metadatos de prueba: no existe ningún archivo real en Storage.
-- ============================================================================

-- Empresa de demostración (debe existir; la crea supabase/seed/seed.sql).
-- Se inserta con ON CONFLICT DO NOTHING por si este seed se aplica solo.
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
-- Contactos de prueba (UUID fijos)
-- ----------------------------------------------------------------------------
INSERT INTO public.contacts (
  id, company_id, type, full_name, cpf, phone, whatsapp, email,
  address_neighborhood, address_city, address_state,
  origin, status, consent_lgpd_at, consent_lgpd_source, notes
) VALUES
  (
    '44444444-4444-4444-4444-444444444444',
    '11111111-1111-1111-1111-111111111111',
    'person',
    'María Propietaria de Prueba (DATOS DE PRUEBA)',
    '123.456.789-00',
    '+55 67 99999-4444', '+55 67 99999-4444',
    'maria.prueba@ejemplo.invalid',
    'Centro', 'Campo Grande', 'MS',
    'referral', 'active',
    now() - interval '10 days', 'formulario de captación (prueba)',
    'Contacto de prueba: propietaria interesada en vender su casa.'
  ),
  (
    '55555555-5555-5555-5555-555555555555',
    '11111111-1111-1111-1111-111111111111',
    'company',
    'Empresa Compradora de Prueba LTDA (DATOS DE PRUEBA)',
    NULL, '+55 67 99999-5555', '+55 67 99999-5555',
    'compras.prueba@ejemplo.invalid',
    'Jardim dos Estados', 'Campo Grande', 'MS',
    'portal', 'prospect',
    NULL, NULL,
    'Contacto de prueba: empresa que busca un galpón para comprar.'
  ),
  (
    '66666666-6666-6666-6666-666666666666',
    '11111111-1111-1111-1111-111111111111',
    'person',
    'João Inquilino de Prueba (DATOS DE PRUEBA)',
    '987.654.321-00',
    '+55 67 99999-6666', '+55 67 99999-6666',
    'joao.prueba@ejemplo.invalid',
    'Vila Margarida', 'Campo Grande', 'MS',
    'whatsapp', 'prospect',
    NULL, NULL,
    'Contacto de prueba: busca apartamento de 2 dormitorios en alquiler.'
  )
ON CONFLICT (id) DO NOTHING;

-- CNPJ de la empresa de prueba (la columna cnpj no se incluyó arriba para
-- no mezclar persona/empresa en el mismo INSERT de valores).
UPDATE public.contacts
SET cnpj = '12.345.678/0001-90'
WHERE id = '55555555-5555-5555-5555-555555555555';

-- ----------------------------------------------------------------------------
-- Papeles (contact_profiles) de los contactos de prueba
-- ----------------------------------------------------------------------------
INSERT INTO public.contact_profiles (company_id, contact_id, role, notes) VALUES
  ('11111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', 'owner', 'Propietaria de prueba.'),
  ('11111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', 'seller', 'Quiere vender su casa (prueba).'),
  ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555', 'buyer', 'Compradora de prueba.'),
  ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555', 'investor', 'Inversionista de prueba.'),
  ('11111111-1111-1111-1111-111111111111', '66666666-6666-6666-6666-666666666666', 'future_tenant', 'Futuro inquilino de prueba.')
ON CONFLICT (company_id, contact_id, role) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Interacciones de prueba (una con seguimiento a 30 días)
-- ----------------------------------------------------------------------------
INSERT INTO public.contact_interactions (
  id, company_id, contact_id, user_id, type, channel, subject, notes,
  occurred_at, next_contact_at, next_contact_reason
) VALUES
  (
    '77777777-7777-7777-7777-777777777777',
    '11111111-1111-1111-1111-111111111111',
    '44444444-4444-4444-4444-444444444444',
    NULL, 'call', 'phone', 'Primera llamada (prueba)',
    'Llamada de prueba: la propietaria confirmó que quiere vender su casa y pidió una tasación.',
    now() - interval '2 days', now() + interval '30 days',
    'Llamar para agendar la visita de tasación (prueba).'
  ),
  (
    '88888888-8888-8888-8888-888888888888',
    '11111111-1111-1111-1111-111111111111',
    '66666666-6666-6666-6666-666666666666',
    NULL, 'whatsapp', 'whatsapp', 'Consulta por WhatsApp (prueba)',
    'Mensaje de prueba: pregunta por apartamentos de 2 dormitorios en alquiler cerca del centro.',
    now() - interval '1 day', NULL, NULL
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Tarea de seguimiento de prueba
-- ----------------------------------------------------------------------------
INSERT INTO public.contact_tasks (
  id, company_id, contact_id, assigned_to, created_by,
  title, description, due_at, priority, status
) VALUES (
  '99999999-9999-9999-9999-999999999999',
  '11111111-1111-1111-1111-111111111111',
  '44444444-4444-4444-4444-444444444444',
  NULL, NULL,
  'Agendar visita de tasación (prueba)',
  'Llamar a la propietaria de prueba y agendar la visita para tasar su casa.',
  now() + interval '30 days',
  'high', 'pending'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Documento de prueba (SOLO metadatos: no existe ningún archivo en Storage)
-- ----------------------------------------------------------------------------
INSERT INTO public.contact_documents (
  id, company_id, contact_id, document_type, file_name, storage_path,
  mime_type, file_size_bytes
) VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '11111111-1111-1111-1111-111111111111',
  '44444444-4444-4444-4444-444444444444',
  'rg',
  'rg-prueba.pdf',
  '11111111-1111-1111-1111-111111111111/clientes/44444444-4444-4444-4444-444444444444/rg-prueba.pdf',
  'application/pdf',
  123456
)
ON CONFLICT (id) DO NOTHING;
