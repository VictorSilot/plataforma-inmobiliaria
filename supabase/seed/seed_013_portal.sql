-- ============================================================================
-- Plataforma Inmobiliaria Inteligente — Seed Etapa 13: portal público
-- *** SOLO PARA DESARROLLO / PRUEBAS — DATOS DE PRUEBA ***
-- Nunca aplicar en producción. Los valores son genéricos y no
-- corresponden a ningún inmueble, persona ni documento real.
--
-- Uso (Supabase, después de aplicar las migraciones 001–013 y de haber
-- aplicado supabase/seed/seed.sql y seed_004_inmuebles.sql):
--   psql / SQL Editor: ejecutar este archivo.
--
-- Reutiliza la empresa de demostración de seed.sql
-- (11111111-1111-1111-1111-111111111111) y los inmuebles de prueba de
-- seed_004_inmuebles.sql, y crea:
--   * 2 anuncios PUBLICADOS (APT-0001 y CAS-0002),
--   * 1 anuncio en BORRADOR (TER-0003: inmueble sin publicar),
--   * estadísticas de prueba para los 2 anuncios publicados,
--   * 1 consulta de prueba con su lead en el CRM (origen 'portal').
--
-- NOTA — CAS-0002: seed_004 lo creó con estado 'under_negotiation'.
-- Para que el portal de prueba tenga 2 anuncios publicados visibles,
-- este seed lo pasa a 'available' (es dato de prueba y el cambio es
-- explícito). Un anuncio publicado de un inmueble no disponible NO
-- aparecería en el portal igualmente: el servicio público filtra por
-- listings.status = 'published' Y properties.status = 'available'.
-- ============================================================================

-- CAS-0002 pasa a disponible para la demostración del portal (ver nota).
UPDATE public.properties
SET status = 'available', updated_at = now()
WHERE id = '77777777-7777-7777-7777-777777777777';

-- ----------------------------------------------------------------------------
-- Anuncios de prueba.
-- ----------------------------------------------------------------------------
INSERT INTO public.listings (
  id, company_id, property_id, status, is_featured, priority,
  public_title, public_description, published_at
) VALUES
  ('13131313-1313-1313-1313-131313131313',
   '11111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   'published', true, 10,
   'Apartamento 2 dormitorios en el Centro (PRUEBA)',
   'Anuncio de prueba: apartamento con 2 dormitorios, 1 suite y varanda, cerca de todo en el Centro.',
   '2026-12-08 10:00:00+00'),
  ('23232323-2323-2323-2323-232323232323',
   '11111111-1111-1111-1111-111111111111',
   '77777777-7777-7777-7777-777777777777',
   'published', false, 0,
   'Casa 3 dormitorios en Jardim dos Estados (PRUEBA)',
   'Anuncio de prueba: casa con piscina y churrasqueira en barrio tranquilo.',
   '2026-12-08 11:00:00+00'),
  ('34343434-3434-3434-3434-343434343434',
   '11111111-1111-1111-1111-111111111111',
   '88888888-8888-8888-8888-888888888888',
   'draft', false, 0,
   'Terreno 12x30 en el barrio Tiradentes (PRUEBA)',
   'Anuncio de prueba SIN publicar: no debe aparecer en el portal.',
   NULL)
ON CONFLICT (property_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Estadísticas de prueba de los anuncios publicados.
-- (Los clics nunca se presentan solos como indicador de calidad: ver
-- el panel de publicación.)
-- ----------------------------------------------------------------------------
INSERT INTO public.listing_stats (
  id, company_id, listing_id,
  views_count, contacts_count, favorites_count, clicks_count,
  last_viewed_at
) VALUES
  ('45454545-4545-4545-4545-454545454545',
   '11111111-1111-1111-1111-111111111111',
   '13131313-1313-1313-1313-131313131313',
   12, 2, 1, 5, '2026-12-08 12:00:00+00'),
  ('56565656-5656-5656-5656-565656565656',
   '11111111-1111-1111-1111-111111111111',
   '23232323-2323-2323-2323-232323232323',
   3, 0, 0, 1, '2026-12-08 12:30:00+00')
ON CONFLICT (listing_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Lead de prueba del portal: contacto con origin = 'portal' +
-- interacción en el historial + consulta en listing_inquiries.
-- ----------------------------------------------------------------------------
INSERT INTO public.contacts (
  id, company_id, type, full_name, phone, email, origin, status
) VALUES (
  '12121212-1212-1212-1212-121212121212',
  '11111111-1111-1111-1111-111111111111', 'person',
  'Visitante de Prueba (DATOS DE PRUEBA)',
  '+55 67 99999-0013', 'visitante@prueba.invalid', 'portal', 'prospect'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contact_profiles (company_id, contact_id, role)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  '12121212-1212-1212-1212-121212121212',
  'buyer'
)
ON CONFLICT (company_id, contact_id, role) DO NOTHING;

INSERT INTO public.contact_interactions (
  id, company_id, contact_id, user_id, type, channel,
  subject, notes, occurred_at
) VALUES (
  '67676767-6767-6767-6767-676767676767',
  '11111111-1111-1111-1111-111111111111',
  '12121212-1212-1212-1212-121212121212',
  NULL, 'note', 'portal',
  'Consulta desde el portal',
  'Consulta de prueba desde el portal sobre el anuncio APT-0001 (PRUEBA).',
  '2026-12-08 12:00:00+00'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.listing_inquiries (
  id, company_id, listing_id, contact_id,
  visitor_name, visitor_email, visitor_phone, message, status
) VALUES (
  '78787878-7878-7878-7878-787878787878',
  '11111111-1111-1111-1111-111111111111',
  '13131313-1313-1313-1313-131313131313',
  '12121212-1212-1212-1212-121212121212',
  'Visitante de Prueba (DATOS DE PRUEBA)',
  'visitante@prueba.invalid', '+55 67 99999-0013',
  'Mensaje de prueba: me interesa el apartamento, ¿sigue disponible?',
  'new'
)
ON CONFLICT (id) DO NOTHING;
