-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed Etapa 4: inmuebles y captaciones
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ningún inmueble, persona ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001–004 y de haber
-- aplicado supabase/seed/seed.sql):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql
-- (11111111-1111-1111-1111-111111111111) y crea:
--   * 2 contactos propietarios de prueba (UUID fijos 4xxxxxxx),
--   * 3 inmuebles de prueba (APT, CAS y TER),
--   * 3 filas de property_media (rutas `pendiente/...`: no hay archivos
--     reales en Storage; la galería las muestra como pendientes de subir),
--   * 1 captación de prueba y 2 eventos de property_history.
--
-- NOTA — corredor captador: `captures.broker_id` es NOT NULL y referencia
-- `brokers(id)` (modelo §5.4). La fila del corredor de prueba se inserta
-- justo antes de la captación (con los mismos valores que usa
-- seed_005_corredores_visitas.sql, que hace ON CONFLICT DO NOTHING y por
-- tanto no la duplica). En un Supabase real, crea la captación desde la
-- aplicación con un corredor existente.
-- ============================================================================

-- Empresa de demostración (debe existir; la crea seed.sql).
-- Se comprueba implícitamente por las FK de company_id.

-- ----------------------------------------------------------------------------
-- Contactos propietarios de prueba (la tabla contacts es de la migración 001;
-- la Etapa 3 (CRM) es la dueña de su interfaz, aquí solo se crean los
-- propietarios que necesitan los inmuebles de prueba).
-- ----------------------------------------------------------------------------
INSERT INTO public.contacts (
  id, company_id, type, full_name, phone, email, address_neighborhood,
  address_city, address_state, status
) VALUES
  ('44444444-4444-4444-4444-444444444444',
   '11111111-1111-1111-1111-111111111111', 'person',
   'Propietaria de Prueba Uno (DATOS DE PRUEBA)',
   '+55 67 99999-0001', 'propietaria1@prueba.invalid',
   'Centro', 'Campo Grande', 'MS', 'active'),
  ('55555555-5555-5555-5555-555555555555',
   '11111111-1111-1111-1111-111111111111', 'person',
   'Propietario de Prueba Dos (DATOS DE PRUEBA)',
   '+55 67 99999-0002', 'propietario2@prueba.invalid',
   'Jardim dos Estados', 'Campo Grande', 'MS', 'active')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Inmuebles de prueba.
-- ----------------------------------------------------------------------------
INSERT INTO public.properties (
  id, company_id, code, title, description, type, purpose, status,
  condition, owner_id, address_street, address_number,
  address_neighborhood, address_city, address_state,
  total_area_m2, built_area_m2, bedrooms, suites, bathrooms, garages,
  features, sale_price, rent_price, condo_fee
) VALUES
  ('66666666-6666-6666-6666-666666666666',
   '11111111-1111-1111-1111-111111111111',
   'APT-0001', 'Apartamento 2 dormitorios en el Centro (PRUEBA)',
   'Inmueble de prueba: apartamento con 2 dormitorios, 1 suite y varanda.',
   'apartment', 'sale_and_rent', 'available', 'good',
   '44444444-4444-4444-4444-444444444444',
   'Rua 14 de Julho', '1000', 'Centro', 'Campo Grande', 'MS',
   85.00, 78.00, 2, 1, 2, 1,
   '{"mobiliado": true, "ar_condicionado": true, "varanda_gourmet": true}'::jsonb,
   450000.00, 2800.00, 450.00),
  ('77777777-7777-7777-7777-777777777777',
   '11111111-1111-1111-1111-111111111111',
   'CAS-0002', 'Casa 3 dormitorios en Jardim dos Estados (PRUEBA)',
   'Inmueble de prueba: casa con piscina y churrasqueira.',
   'house', 'sale', 'under_negotiation', 'excellent',
   '55555555-5555-5555-5555-555555555555',
   'Rua Euclides da Cunha', '500', 'Jardim dos Estados', 'Campo Grande', 'MS',
   360.00, 180.00, 3, 1, 2, 2,
   '{"piscina": true, "churrasqueira": true, "garagem_coberta": true}'::jsonb,
   890000.00, NULL, NULL),
  ('88888888-8888-8888-8888-888888888888',
   '11111111-1111-1111-1111-111111111111',
   'TER-0003', 'Terreno 12x30 en el barrio Tiradentes (PRUEBA)',
   'Inmueble de prueba: terreno plano, sin propietario asignado todavía.',
   'land', 'sale', 'capture', 'regular',
   NULL,
   'Rua Tiradentes', '250', 'Tiradentes', 'Campo Grande', 'MS',
   360.00, NULL, 0, 0, 0, 0,
   '{}'::jsonb,
   180000.00, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Fotos de prueba (solo metadatos: no hay archivos reales en Storage).
-- Las rutas `pendiente/...` hacen que la galería las muestre como
-- pendientes de subir (ver services/photos.ts).
-- ----------------------------------------------------------------------------
INSERT INTO public.property_media (
  id, company_id, property_id, media_type, storage_path, file_name,
  mime_type, sort_order, is_cover, caption
) VALUES
  ('99999999-9999-9999-9999-999999999999',
   '11111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   'photo', 'pendiente/fachada-apt-0001.jpg', 'fachada-apt-0001.jpg',
   'image/jpeg', 0, true, 'Fachada (PRUEBA, sin archivo en Storage)'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   'photo', 'pendiente/sala-apt-0001.jpg', 'sala-apt-0001.jpg',
   'image/jpeg', 1, false, 'Sala (PRUEBA, sin archivo en Storage)'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   '11111111-1111-1111-1111-111111111111',
   '77777777-7777-7777-7777-777777777777',
   'photo', 'pendiente/piscina-cas-0002.jpg', 'piscina-cas-0002.jpg',
   'image/jpeg', 0, true, 'Piscina (PRUEBA, sin archivo en Storage)')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Fila del corredor de prueba (necesaria porque la captación exige
-- broker_id NOT NULL; seed_005 la reutiliza con ON CONFLICT DO NOTHING).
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
-- Captación de prueba (APT-0001, propietaria Uno, corredor Carlos).
-- ----------------------------------------------------------------------------
INSERT INTO public.captures (
  id, company_id, property_id, broker_id, owner_id,
  capture_date, start_date, end_date, exclusivity,
  commission_percent, terms, status
) VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  '11111111-1111-1111-1111-111111111111',
  '66666666-6666-6666-6666-666666666666',
  '66666666-6666-6666-6666-666666666666',
  '44444444-4444-4444-4444-444444444444',
  '2026-12-01', '2026-12-01', '2027-05-31', 'exclusive',
  NULL,
  'Captación de prueba. Comisión no pactada todavía (sin valor por defecto en el modelo).',
  'active'
)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Historial de prueba del APT-0001.
-- ----------------------------------------------------------------------------
INSERT INTO public.property_history (
  id, company_id, property_id, user_id, event_type, description,
  old_value, new_value, occurred_at
) VALUES
  ('dddddddd-dddd-dddd-dddd-dddddddddddd',
   '11111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   '33333333-3333-3333-3333-333333333333',
   'status_change', 'Estado cambiado de "capture" a "available".',
   'capture', 'available', '2026-12-02 10:00:00+00'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
   '11111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   '33333333-3333-3333-3333-333333333333',
   'price_change', 'Precio actualizado (venta: R$ 430.000,00 → R$ 450.000,00).',
   'venta=R$ 430.000,00; alquiler=R$ 2.800,00',
   'venta=R$ 450.000,00; alquiler=R$ 2.800,00',
   '2026-12-03 15:30:00+00')
ON CONFLICT (id) DO NOTHING;
